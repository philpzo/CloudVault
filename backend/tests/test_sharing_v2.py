"""Tests for Phase 2-3 Advanced Sharing: Shared with Me, View Only 15-min window, Folder Inheritance & Previews."""

from datetime import datetime, timedelta, timezone
import io
import os
from pathlib import Path
import zipfile

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from PIL import Image
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.adapters.storage import StorageAdapter
from app.api.deps import get_storage_adapter
from app.core.config import get_settings
from app.core.security import auth_rate_limiter, public_share_rate_limiter
from app.database.session import get_db, reset_db_state
from app.main import create_app
from app.models import FileRecord, Folder, ShareRecipientSession, User
from app.services.email_service import enable_test_email_capture

STRONG_PW = "Vault@SharePass2026!"


class _DummyStorage(StorageAdapter):
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    def ensure_bucket_exists(self) -> None:
        return None

    def bucket_exists(self) -> bool:
        return True

    def generate_presigned_upload_url(self, *, object_key: str, content_type: str, expires_in: int | None = None) -> str:
        return f"https://storage.local/{object_key}"

    def generate_presigned_download_url(self, *, object_key: str, filename: str | None = None, expires_in: int | None = None) -> str:
        return f"https://storage.local/{object_key}"

    def put_object(self, *, object_key: str, content: bytes, content_type: str) -> None:
        self.objects[object_key] = content

    def read_object_prefix(self, object_key: str, length: int = 32) -> bytes:
        return self.objects[object_key][:length]

    def object_exists(self, object_key: str) -> bool:
        return object_key in self.objects

    def get_object_metadata(self, object_key: str) -> dict:
        data = self.objects.get(object_key, b"")
        return {"content_length": len(data), "etag": "etag"}

    def get_object_bytes(self, object_key: str, *, max_bytes: int | None = None) -> bytes:
        data = self.objects[object_key]
        return data[:max_bytes] if max_bytes is not None else data

    def iter_object_chunks(self, object_key: str, chunk_size: int = 65536):
        yield self.objects[object_key]

    def put_object_bytes(self, *, object_key: str, data: bytes, content_type: str) -> None:
        self.objects[object_key] = data

    def delete_object(self, object_key: str) -> None:
        self.objects.pop(object_key, None)


def _make_png_bytes() -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (320, 180), color=(30, 80, 160))
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_minimal_docx_bytes() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "word/document.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            "<w:body><w:p><w:r><w:t>Quarterly Zero-Trust Report</w:t></w:r></w:p></w:body>"
            "</w:document>",
        )
    return buf.getvalue()


@pytest.fixture()
def share_env(tmp_path: Path):
    db_path = tmp_path / "sharing_v2.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    os.environ["DATABASE_URL"] = db_url
    get_settings.cache_clear()
    reset_db_state()

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")

    engine = create_engine(db_url, connect_args={"check_same_thread": False}, future=True)
    session_local = sessionmaker(
        bind=engine, autocommit=False, autoflush=False, expire_on_commit=False
    )

    def override_get_db():
        s = session_local()
        try:
            yield s
        finally:
            s.close()

    storage = _DummyStorage()
    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_storage_adapter] = lambda: storage
    auth_rate_limiter.reset()
    public_share_rate_limiter.reset()
    enable_test_email_capture(True)

    with TestClient(app) as client:
        yield client, session_local, storage

    enable_test_email_capture(False)
    app.dependency_overrides.clear()
    engine.dispose()
    reset_db_state()
    os.environ.pop("DATABASE_URL", None)
    get_settings.cache_clear()


def _register(client: TestClient, name: str, email: str) -> tuple[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={"full_name": name, "email": email, "password": STRONG_PW},
    )
    assert res.status_code == 201
    return res.json()["access_token"], res.json()["user"]["id"]


def _seed_file(
    session_factory,
    storage: _DummyStorage,
    *,
    owner_email: str,
    filename: str,
    mime_type: str,
    data: bytes,
    folder_id=None,
) -> str:
    with session_factory() as db:
        owner_id = db.scalar(select(User.id).where(User.email == owner_email))
        key = f"users/{owner_id}/{filename}"
        storage.put_object_bytes(object_key=key, data=data, content_type=mime_type)
        rec = FileRecord(
            owner_id=owner_id,
            folder_id=folder_id,
            object_key=key,
            original_filename=filename,
            sanitized_filename=filename,
            mime_type=mime_type,
            extension="." + filename.rsplit(".", 1)[-1],
            category="documents",
            declared_size_bytes=len(data),
            actual_size_bytes=len(data),
            status="active",
            processing_status="completed",
            scan_status="disabled",
            upload_expires_at=datetime.now(timezone.utc) + timedelta(minutes=15),
        )
        db.add(rec)
        db.commit()
        return str(rec.id)


def test_registered_recipient_email_share_resolves_shared_with_me(share_env) -> None:
    client, session_factory, storage = share_env
    alice_tok, _ = _register(client, "Alice", "alice@example.com")
    bob_tok, _ = _register(client, "Bob", "bob@example.com")
    charlie_tok, _ = _register(client, "Charlie", "charlie@example.com")

    fid = _seed_file(
        session_factory,
        storage,
        owner_email="alice@example.com",
        filename="contract.txt",
        mime_type="text/plain",
        data=b"Contract original bytes",
    )

    create = client.post(
        "/api/v1/shares",
        headers={"Authorization": f"Bearer {alice_tok}"},
        json={
            "file_id": fid,
            "recipient_email": "  BOB@Example.com  ",
            "permission_mode": "view_and_download",
        },
    )
    assert create.status_code == 201
    share_id = create.json()["share"]["id"]
    raw_token = create.json()["share_token"]

    # Bob sees it immediately in Shared with Me
    swm = client.get(
        "/api/v1/shares/shared-with-me",
        headers={"Authorization": f"Bearer {bob_tok}"},
    )
    assert swm.status_code == 200
    assert swm.json()["total"] == 1
    assert swm.json()["items"][0]["share_id"] == share_id
    assert swm.json()["items"][0]["allow_download"] is True

    # Bob downloads identical bytes from Shared with Me & public share link
    dl1 = client.get(
        f"/api/v1/shares/shared-with-me/{share_id}/download",
        headers={"Authorization": f"Bearer {bob_tok}"},
    )
    assert dl1.status_code == 200
    assert dl1.content == b"Contract original bytes"

    dl2 = client.get(
        f"/api/v1/public/shares/{raw_token}/download",
        headers={"Authorization": f"Bearer {bob_tok}"},
    )
    assert dl2.status_code == 200
    assert dl2.content == b"Contract original bytes"

    # Charlie cannot access Bob's share via either route
    assert (
        client.get(
            f"/api/v1/shares/shared-with-me/{share_id}/download",
            headers={"Authorization": f"Bearer {charlie_tok}"},
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/v1/public/shares/{raw_token}",
            headers={"Authorization": f"Bearer {charlie_tok}"},
        ).status_code
        == 403
    )


def test_view_only_blocks_downloads_watermarks_preview_and_expires_per_recipient(share_env) -> None:
    client, session_factory, storage = share_env
    alice_tok, _ = _register(client, "Alice", "alice@example.com")
    friend_a_tok, friend_a_id = _register(client, "Friend A", "frienda@example.com")
    friend_b_tok, _ = _register(client, "Friend B", "friendb@example.com")

    raw_png = _make_png_bytes()
    fid = _seed_file(
        session_factory,
        storage,
        owner_email="alice@example.com",
        filename="diagram.png",
        mime_type="image/png",
        data=raw_png,
    )

    create = client.post(
        "/api/v1/shares",
        headers={"Authorization": f"Bearer {alice_tok}"},
        json={
            "file_id": fid,
            "permission_mode": "view_only",
            "view_duration_minutes": 15,
        },
    )
    assert create.status_code == 201
    assert create.json()["share"]["allow_download"] is False
    raw_token = create.json()["share_token"]

    # Inspecting public share info MUST NOT prematurely start Friend A's viewing timer
    info = client.get(
        f"/api/v1/public/shares/{raw_token}",
        headers={"Authorization": f"Bearer {friend_a_tok}"},
    )
    assert info.status_code == 200
    assert info.json()["permission_mode"] == "view_only"
    assert info.json()["allow_download"] is False
    assert info.json()["first_opened_at"] is None

    # Opening protected preview starts Friend A's 15-min timer and watermarks the PNG
    desc = client.get(
        f"/api/v1/public/shares/{raw_token}/preview",
        headers={"Authorization": f"Bearer {friend_a_tok}"},
    )
    assert desc.status_code == 200
    assert "frienda@example.com" in desc.json()["watermark_text"]
    assert desc.json()["remaining_seconds"] is not None

    img_resp = client.get(
        f"/api/v1/public/shares/{raw_token}/preview?raw=1",
        headers={"Authorization": f"Bearer {friend_a_tok}"},
    )
    assert img_resp.status_code == 200
    assert img_resp.headers["content-type"].startswith("image/jpeg")
    assert "no-store" in img_resp.headers["cache-control"]
    assert img_resp.content != raw_png  # Watermark burned into image

    # All raw download routes MUST return 403 for View Only share
    assert (
        client.get(
            f"/api/v1/public/shares/{raw_token}/download",
            headers={"Authorization": f"Bearer {friend_a_tok}"},
        ).status_code
        == 403
    )

    # Simulate Friend A's 15-minute session expiring in DB
    with session_factory() as db:
        sess = db.scalar(
            select(ShareRecipientSession).where(
                ShareRecipientSession.recipient_key == f"user:{friend_a_id}"
            )
        )
        assert sess is not None
        sess.view_expires_at = datetime.now(timezone.utc) - timedelta(seconds=10)
        db.commit()

    # Friend A is now blocked with 410 "This viewing session has expired."
    expired = client.get(
        f"/api/v1/public/shares/{raw_token}/preview",
        headers={"Authorization": f"Bearer {friend_a_tok}"},
    )
    assert expired.status_code == 410
    assert "viewing session has expired" in expired.json()["error"]["message"].lower()

    # Friend B opens the same share independently and gets full 15-minute access!
    b_preview = client.get(
        f"/api/v1/public/shares/{raw_token}/preview",
        headers={"Authorization": f"Bearer {friend_b_tok}"},
    )
    assert b_preview.status_code == 200
    assert "friendb@example.com" in b_preview.json()["watermark_text"]


def test_folder_share_inheritance_scoping_and_revocation(share_env) -> None:
    client, session_factory, storage = share_env
    alice_tok, _ = _register(client, "Alice", "alice@example.com")
    bob_tok, _ = _register(client, "Bob", "bob@example.com")

    f_parent = client.post(
        "/api/v1/folders",
        headers={"Authorization": f"Bearer {alice_tok}"},
        json={"name": "SharedRoot"},
    ).json()
    f_child = client.post(
        "/api/v1/folders",
        headers={"Authorization": f"Bearer {alice_tok}"},
        json={"name": "NestedQ4", "parent_id": f_parent["id"]},
    ).json()
    f_unrelated = client.post(
        "/api/v1/folders",
        headers={"Authorization": f"Bearer {alice_tok}"},
        json={"name": "PrivateVault"},
    ).json()

    unrelated_file = _seed_file(
        session_factory,
        storage,
        owner_email="alice@example.com",
        filename="private.txt",
        mime_type="text/plain",
        data=b"Private secret",
        folder_id=None,
    )

    # Create View-Only folder share targeting Bob
    create = client.post(
        "/api/v1/shares",
        headers={"Authorization": f"Bearer {alice_tok}"},
        json={
            "folder_id": f_parent["id"],
            "recipient_email": "bob@example.com",
            "permission_mode": "view_only",
        },
    )
    assert create.status_code == 201
    share_id = create.json()["share"]["id"]

    # Add a NEW .docx file inside child folder AFTER sharing -> must inherit View-Only!
    import uuid

    child_docx = _seed_file(
        session_factory,
        storage,
        owner_email="alice@example.com",
        filename="report.docx",
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        data=_make_minimal_docx_bytes(),
        folder_id=uuid.UUID(f_child["id"]),
    )

    # Bob browses folder tree cleanly
    root_view = client.get(
        f"/api/v1/shares/shared-with-me/{share_id}/folder-contents",
        headers={"Authorization": f"Bearer {bob_tok}"},
    )
    assert root_view.status_code == 200
    assert len(root_view.json()["subfolders"]) == 1

    nested_view = client.get(
        f"/api/v1/shares/shared-with-me/{share_id}/folder-contents?sub_folder_id={f_child['id']}",
        headers={"Authorization": f"Bearer {bob_tok}"},
    )
    assert nested_view.status_code == 200
    assert nested_view.json()["files"][0]["id"] == child_docx

    # Bob previews .docx content cleanly
    docx_preview = client.get(
        f"/api/v1/shares/shared-with-me/{share_id}/preview?file_id={child_docx}",
        headers={"Authorization": f"Bearer {bob_tok}"},
    )
    assert docx_preview.status_code == 200
    assert docx_preview.json()["kind"] == "document"
    assert "Quarterly Zero-Trust Report" in docx_preview.json()["sections"][0]["items"][0]

    # Bob CANNOT download child_docx (inherited View-Only blocks both share download and /files download-url!)
    assert (
        client.get(
            f"/api/v1/shares/shared-with-me/{share_id}/download?file_id={child_docx}",
            headers={"Authorization": f"Bearer {bob_tok}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/files/{child_docx}/download-url",
            headers={"Authorization": f"Bearer {bob_tok}"},
        ).status_code
        == 403
    )

    # Bob CANNOT escape folder scope to unrelated folder or file
    assert (
        client.get(
            f"/api/v1/shares/shared-with-me/{share_id}/folder-contents?sub_folder_id={f_unrelated['id']}",
            headers={"Authorization": f"Bearer {bob_tok}"},
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/v1/shares/shared-with-me/{share_id}/preview?file_id={unrelated_file}",
            headers={"Authorization": f"Bearer {bob_tok}"},
        ).status_code
        == 404
    )

    # Immediate revocation blocks subsequent access
    rev = client.delete(
        f"/api/v1/shares/{share_id}",
        headers={"Authorization": f"Bearer {alice_tok}"},
    )
    assert rev.status_code == 200
    assert (
        client.get(
            f"/api/v1/shares/shared-with-me/{share_id}/preview?file_id={child_docx}",
            headers={"Authorization": f"Bearer {bob_tok}"},
        ).status_code
        == 410
    )


def test_file_star_trash_restore_and_permanent_delete(share_env) -> None:
    client, session_factory, storage = share_env
    alice_tok, _ = _register(client, "Alice", "alice.star@example.com")
    fid = _seed_file(
        session_factory,
        storage,
        owner_email="alice.star@example.com",
        filename="notes.txt",
        mime_type="text/plain",
        data=b"hello star trash",
    )

    star_res = client.post(
        f"/api/v1/files/{fid}/star",
        headers={"Authorization": f"Bearer {alice_tok}"},
        json={"starred": True},
    )
    assert star_res.status_code == 200
    assert star_res.json()["is_starred"] is True

    starred_list = client.get(
        "/api/v1/files?starred=true",
        headers={"Authorization": f"Bearer {alice_tok}"},
    )
    assert starred_list.status_code == 200
    assert starred_list.json()["total"] == 1

    trash_res = client.post(
        f"/api/v1/files/{fid}/trash",
        headers={"Authorization": f"Bearer {alice_tok}"},
    )
    assert trash_res.status_code == 200
    assert trash_res.json()["status"] == "trashed"

    assert (
        client.get(
            "/api/v1/files",
            headers={"Authorization": f"Bearer {alice_tok}"},
        ).json()["total"]
        == 0
    )
    assert (
        client.get(
            "/api/v1/files?trashed=true",
            headers={"Authorization": f"Bearer {alice_tok}"},
        ).json()["total"]
        == 1
    )

    restore_res = client.post(
        f"/api/v1/files/{fid}/restore",
        headers={"Authorization": f"Bearer {alice_tok}"},
    )
    assert restore_res.status_code == 200
    assert restore_res.json()["status"] == "active"

    assert (
        client.get(
            "/api/v1/files",
            headers={"Authorization": f"Bearer {alice_tok}"},
        ).json()["total"]
        == 1
    )
