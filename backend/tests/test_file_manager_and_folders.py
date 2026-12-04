"""Module 4 tests for file manager operations, nested folders, consistency, and user isolation."""

import os
import uuid
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.adapters.storage import StorageAdapterError
from app.api.deps import get_storage_adapter
from app.core.config import get_settings
from app.core.security import auth_rate_limiter
from app.database.session import get_db, reset_db_state
from app.main import create_app
from app.models import FileRecord, StorageQuota
from tests.test_files_upload import LocalS3ContractAdapter, VALID_PASSWORD, VALID_PDF_BYTES, VALID_PNG_BYTES


class FailingDeleteStorageAdapter(LocalS3ContractAdapter):
    """Test double simulating a storage outage during object deletion."""

    def __init__(self, inner: LocalS3ContractAdapter) -> None:
        super().__init__(inner.bucket_name)
        self.objects = inner.objects
        self.signed_tokens = inner.signed_tokens
        self.fail_delete = True

    def delete_object(self, object_key: str) -> None:
        if self.fail_delete:
            raise StorageAdapterError("Simulated MinIO outage on delete")
        super().delete_object(object_key)


@pytest.fixture()
def manager_env(tmp_path: Path):
    """Provide migrated DB (through 0003), FastAPI TestClient, and local S3 adapter."""
    db_path = tmp_path / "cloudvault_manager_test.db"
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
    testing_session_local = sessionmaker(
        bind=engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )

    def override_get_db():
        session = testing_session_local()
        try:
            yield session
        finally:
            session.close()

    storage = LocalS3ContractAdapter()
    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_storage_adapter] = lambda: storage
    auth_rate_limiter.reset()

    with TestClient(app) as client:
        yield client, testing_session_local, storage, app

    app.dependency_overrides.clear()
    engine.dispose()
    reset_db_state()
    os.environ.pop("DATABASE_URL", None)
    get_settings.cache_clear()


def _register(client: TestClient, email: str, name: str = "User") -> tuple[dict[str, str], str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"full_name": name, "email": email, "password": VALID_PASSWORD},
    )
    assert resp.status_code == 201
    data = resp.json()
    return {"Authorization": f"Bearer {data['access_token']}"}, data["user"]["id"]


def _upload_file(
    client: TestClient,
    storage: LocalS3ContractAdapter,
    headers: dict[str, str],
    *,
    filename: str,
    content_type: str,
    body: bytes,
    folder_id: str | None = None,
) -> dict:
    payload: dict = {
        "filename": filename,
        "content_type": content_type,
        "size_bytes": len(body),
    }
    if folder_id is not None:
        payload["folder_id"] = folder_id

    init = client.post("/api/v1/files/upload-url", headers=headers, json=payload)
    assert init.status_code == 200
    init_data = init.json()
    assert (
        storage.simulate_client_put(
            upload_url=init_data["upload_url"],
            content_type=content_type,
            body=body,
        )
        == 200
    )
    comp = client.post(
        "/api/v1/files/complete",
        headers=headers,
        json={"file_id": init_data["file_id"]},
    )
    assert comp.status_code == 200
    return comp.json()


def test_file_pagination_search_filter_and_sorting(manager_env) -> None:
    client, _, storage, _ = manager_env
    headers, _ = _register(client, "search@example.com")

    _upload_file(
        client,
        storage,
        headers,
        filename="beta-notes.txt",
        content_type="text/plain",
        body=b"hello world",  # 11 bytes
    )
    _upload_file(
        client,
        storage,
        headers,
        filename="alpha-spec.pdf",
        content_type="application/pdf",
        body=VALID_PDF_BYTES,  # 46 bytes
    )
    _upload_file(
        client,
        storage,
        headers,
        filename="diagram.png",
        content_type="image/png",
        body=VALID_PNG_BYTES,  # 24 bytes
    )

    # Sort by name ascending + pagination
    page1 = client.get(
        "/api/v1/files?sort_by=name&sort_order=asc&page=1&page_size=2",
        headers=headers,
    )
    assert page1.status_code == 200
    p1 = page1.json()
    assert p1["total"] == 3
    assert p1["total_pages"] == 2
    assert [item["original_filename"] for item in p1["items"]] == [
        "alpha-spec.pdf",
        "beta-notes.txt",
    ]

    page2 = client.get(
        "/api/v1/files?sort_by=name&sort_order=asc&page=2&page_size=2",
        headers=headers,
    )
    assert [item["original_filename"] for item in page2.json()["items"]] == ["diagram.png"]

    # Sort by size descending
    by_size = client.get("/api/v1/files?sort_by=size&sort_order=desc", headers=headers).json()
    assert [item["original_filename"] for item in by_size["items"]] == [
        "alpha-spec.pdf",
        "diagram.png",
        "beta-notes.txt",
    ]

    # Search by filename
    search = client.get("/api/v1/files?search=spec", headers=headers).json()
    assert search["total"] == 1
    assert search["items"][0]["original_filename"] == "alpha-spec.pdf"

    # Filter by category and extension
    by_cat = client.get("/api/v1/files?file_type=images", headers=headers).json()
    assert [item["original_filename"] for item in by_cat["items"]] == ["diagram.png"]

    by_ext = client.get("/api/v1/files?file_type=pdf", headers=headers).json()
    assert [item["original_filename"] for item in by_ext["items"]] == ["alpha-spec.pdf"]


def test_file_detail_download_rename_and_delete(manager_env) -> None:
    client, session_factory, storage, _ = manager_env
    headers, user_id = _register(client, "ops@example.com")

    uploaded = _upload_file(
        client,
        storage,
        headers,
        filename="initial.pdf",
        content_type="application/pdf",
        body=VALID_PDF_BYTES,
    )
    file_id = uploaded["id"]

    # Detail
    detail = client.get(f"/api/v1/files/{file_id}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["storage_exists"] is True
    assert detail.json()["breadcrumbs"] == []

    # Download URL
    dl = client.get(f"/api/v1/files/{file_id}/download-url", headers=headers)
    assert dl.status_code == 200
    assert "X-Amz-Expires=" in dl.json()["download_url"]

    # Rename (auto-preserving extension when omitted)
    renamed = client.patch(
        f"/api/v1/files/{file_id}",
        headers=headers,
        json={"name": "renamed-report"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["original_filename"] == "renamed-report.pdf"

    # Reject changing extension on rename
    bad_rename = client.patch(
        f"/api/v1/files/{file_id}",
        headers=headers,
        json={"name": "renamed-report.exe"},
    )
    assert bad_rename.status_code == 422

    # Delete removes object and reclaims quota
    deleted = client.delete(f"/api/v1/files/{file_id}", headers=headers)
    assert deleted.status_code == 200
    assert deleted.json()["status"] == "deleted"
    assert not storage.object_exists(detail.json()["object_key"])

    # Duplicate delete safely returns 404
    dup_delete = client.delete(f"/api/v1/files/{file_id}", headers=headers)
    assert dup_delete.status_code == 404

    with session_factory() as db:
        quota = db.scalar(
            select(StorageQuota).where(StorageQuota.user_id == uuid.UUID(user_id))
        )
        assert quota is not None
        assert quota.used_storage_bytes == 0


def test_storage_consistency_on_delete_failure_and_missing_object_reconcile(manager_env) -> None:
    client, session_factory, storage, app = manager_env
    headers, user_id = _register(client, "consistency@example.com")

    uploaded = _upload_file(
        client,
        storage,
        headers,
        filename="consistent.png",
        content_type="image/png",
        body=VALID_PNG_BYTES,
    )
    file_id = uploaded["id"]
    detail = client.get(f"/api/v1/files/{file_id}", headers=headers).json()

    # Simulate MinIO failure during delete -> DB must remain active & quota untouched
    failing_storage = FailingDeleteStorageAdapter(storage)
    app.dependency_overrides[get_storage_adapter] = lambda: failing_storage

    fail_del = client.delete(f"/api/v1/files/{file_id}", headers=headers)
    assert fail_del.status_code == 503

    app.dependency_overrides[get_storage_adapter] = lambda: storage
    still_there = client.get(f"/api/v1/files/{file_id}", headers=headers)
    assert still_there.status_code == 200

    # Simulate out-of-band missing object in MinIO -> download blocks with 409, reconcile fixes DB & quota
    storage.delete_object(detail["object_key"])
    broken_dl = client.get(f"/api/v1/files/{file_id}/download-url", headers=headers)
    assert broken_dl.status_code == 409

    reconcile = client.post("/api/v1/files/reconcile", headers=headers)
    assert reconcile.status_code == 200
    rec_data = reconcile.json()
    assert rec_data["missing_objects_marked"] == 1
    assert rec_data["recalculated_used_bytes"] == 0

    with session_factory() as db:
        row = db.scalar(select(FileRecord).where(FileRecord.id == uuid.UUID(file_id)))
        assert row is not None
        assert row.status == "failed"
        quota = db.scalar(
            select(StorageQuota).where(StorageQuota.user_id == uuid.UUID(user_id))
        )
        assert quota is not None
        assert quota.used_storage_bytes == 0


def test_nested_folders_move_breadcrumbs_cycle_prevention_and_safe_deletion(manager_env) -> None:
    client, _, storage, _ = manager_env
    headers, _ = _register(client, "folders@example.com")

    root_a = client.post("/api/v1/folders", headers=headers, json={"name": "Engineering"}).json()
    root_b = client.post("/api/v1/folders", headers=headers, json={"name": "Finance"}).json()
    child = client.post(
        "/api/v1/folders",
        headers=headers,
        json={"name": "Architecture", "parent_id": root_a["id"]},
    ).json()
    grandchild = client.post(
        "/api/v1/folders",
        headers=headers,
        json={"name": "Diagrams", "parent_id": child["id"]},
    ).json()

    # Duplicate sibling rejected
    dup = client.post(
        "/api/v1/folders",
        headers=headers,
        json={"name": "engineering"},
    )
    assert dup.status_code == 409

    # Upload file into grandchild folder
    doc = _upload_file(
        client,
        storage,
        headers,
        filename="system.png",
        content_type="image/png",
        body=VALID_PNG_BYTES,
        folder_id=grandchild["id"],
    )

    # Check breadcrumbs
    detail = client.get(f"/api/v1/folders/{grandchild['id']}", headers=headers).json()
    assert [b["name"] for b in detail["breadcrumbs"]] == [
        "Engineering",
        "Architecture",
        "Diagrams",
    ]
    assert len(detail["files"]) == 1

    # Circular move prevention: move root_a into self or grandchild
    self_move = client.patch(
        f"/api/v1/folders/{root_a['id']}",
        headers=headers,
        json={"parent_id": root_a["id"]},
    )
    assert self_move.status_code == 400

    cycle_move = client.patch(
        f"/api/v1/folders/{root_a['id']}",
        headers=headers,
        json={"parent_id": grandchild["id"]},
    )
    assert cycle_move.status_code == 400

    # Non-empty folder deletion rejected safely
    non_empty_del = client.delete(f"/api/v1/folders/{grandchild['id']}", headers=headers)
    assert non_empty_del.status_code == 409

    # Move file to root_b, move grandchild to root, rename, and delete empty folder
    moved_file = client.patch(
        f"/api/v1/files/{doc['id']}",
        headers=headers,
        json={"folder_id": root_b["id"]},
    )
    assert moved_file.status_code == 200
    assert moved_file.json()["folder_id"] == root_b["id"]

    # Move file back to Vault Root (null)
    root_file = client.patch(
        f"/api/v1/files/{doc['id']}",
        headers=headers,
        json={"folder_id": None},
    )
    assert root_file.status_code == 200
    assert root_file.json()["folder_id"] is None

    # Now grandchild is empty and can be deleted
    empty_del = client.delete(f"/api/v1/folders/{grandchild['id']}", headers=headers)
    assert empty_del.status_code == 200

    # Move Architecture folder under Finance and verify updated breadcrumbs
    moved_folder = client.patch(
        f"/api/v1/folders/{child['id']}",
        headers=headers,
        json={"name": "Specs", "parent_id": root_b["id"]},
    )
    assert moved_folder.status_code == 200
    moved_detail = client.get(f"/api/v1/folders/{child['id']}", headers=headers).json()
    assert [b["name"] for b in moved_detail["breadcrumbs"]] == ["Finance", "Specs"]


def test_two_account_isolation_across_files_and_folders(manager_env) -> None:
    client, _, storage, _ = manager_env
    headers_a, _ = _register(client, "user-a@example.com", "User A")
    headers_b, _ = _register(client, "user-b@example.com", "User B")

    folder_a = client.post("/api/v1/folders", headers=headers_a, json={"name": "Private A"}).json()
    file_a = _upload_file(
        client,
        storage,
        headers_a,
        filename="secret-a.pdf",
        content_type="application/pdf",
        body=VALID_PDF_BYTES,
        folder_id=folder_a["id"],
    )

    # User B cannot access, rename, move, download, or delete User A's file or folder
    assert client.get(f"/api/v1/files/{file_a['id']}", headers=headers_b).status_code == 404
    assert client.get(f"/api/v1/files/{file_a['id']}/download-url", headers=headers_b).status_code == 404
    assert client.patch(f"/api/v1/files/{file_a['id']}", headers=headers_b, json={"name": "hacked"}).status_code == 404
    assert client.delete(f"/api/v1/files/{file_a['id']}", headers=headers_b).status_code == 404

    assert client.get(f"/api/v1/folders/{folder_a['id']}", headers=headers_b).status_code == 404
    assert client.patch(f"/api/v1/folders/{folder_a['id']}", headers=headers_b, json={"name": "hacked"}).status_code == 404
    assert client.delete(f"/api/v1/folders/{folder_a['id']}", headers=headers_b).status_code == 404

    # User B cannot upload into User A's folder
    bad_upload = client.post(
        "/api/v1/files/upload-url",
        headers=headers_b,
        json={
            "filename": "intrude.pdf",
            "content_type": "application/pdf",
            "size_bytes": len(VALID_PDF_BYTES),
            "folder_id": folder_a["id"],
        },
    )
    assert bad_upload.status_code == 404
