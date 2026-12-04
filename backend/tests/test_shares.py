"""Module 6 tests for secure file sharing, expiry, immediate revocation, and proxy downloads."""

import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.api.deps import get_storage_adapter
from app.core.config import get_settings
from app.core.security import auth_rate_limiter
from app.database.session import get_db, reset_db_state
from app.main import create_app
from app.models import ActivityLog, Share
from app.services.security_log_service import security_failure_tracker
from app.services.share_service import hash_share_token
from tests.test_files_upload import LocalS3ContractAdapter, VALID_PASSWORD, VALID_PDF_BYTES


@pytest.fixture()
def share_env(tmp_path: Path):
    """Provide migrated DB (0005), TestClient, and local S3 adapter."""
    db_path = tmp_path / "cloudvault_share_test.db"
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
    security_failure_tracker.reset()

    with TestClient(app) as client:
        yield client, testing_session_local, storage

    app.dependency_overrides.clear()
    engine.dispose()
    reset_db_state()
    os.environ.pop("DATABASE_URL", None)
    get_settings.cache_clear()


def _register(client: TestClient, email: str, name: str) -> tuple[dict[str, str], str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"full_name": name, "email": email, "password": VALID_PASSWORD},
    )
    assert resp.status_code == 201
    data = resp.json()
    return {"Authorization": f"Bearer {data['access_token']}"}, data["user"]["id"]


def _upload_pdf(
    client: TestClient,
    storage: LocalS3ContractAdapter,
    headers: dict[str, str],
    filename: str = "report.pdf",
) -> dict:
    init = client.post(
        "/api/v1/files/upload-url",
        headers=headers,
        json={
            "filename": filename,
            "content_type": "application/pdf",
            "size_bytes": len(VALID_PDF_BYTES),
        },
    ).json()
    assert (
        storage.simulate_client_put(
            upload_url=init["upload_url"],
            content_type="application/pdf",
            body=VALID_PDF_BYTES,
        )
        == 200
    )
    comp = client.post(
        "/api/v1/files/complete",
        headers=headers,
        json={"file_id": init["file_id"]},
    )
    assert comp.status_code == 200
    return comp.json()


def test_valid_share_hashing_multiple_accesses_and_streaming_download(share_env) -> None:
    client, session_factory, storage = share_env
    headers, owner_id = _register(client, "owner@example.com", "Owner")
    file_rec = _upload_pdf(client, storage, headers, "public-brief.pdf")

    create_resp = client.post(
        "/api/v1/shares",
        headers=headers,
        json={"file_id": file_rec["id"], "expires_in_minutes": 60},
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    raw_token = created["share_token"]
    share_id = created["share"]["id"]
    assert raw_token.startswith("cv_sh_")
    assert created["share"]["status"] == "active"

    # Raw token is never stored in DB
    with session_factory() as db:
        row = db.scalar(select(Share).where(Share.id == uuid.UUID(share_id)))
        assert row is not None
        assert row.token_hash != raw_token
        assert row.token_hash == hash_share_token(raw_token)

    # Inspect public share info
    info = client.get(f"/api/v1/public/shares/{raw_token}")
    assert info.status_code == 200
    assert info.json()["filename"] == "public-brief.pdf"
    assert info.json()["access_count"] == 0

    # Multiple streaming downloads increment access_count and enforce no-store caching
    dl1 = client.get(f"/api/v1/public/shares/{raw_token}/download")
    assert dl1.status_code == 200
    assert dl1.content == VALID_PDF_BYTES
    assert dl1.headers.get("cache-control") == "no-store"

    dl2 = client.get(f"/api/v1/public/shares/{raw_token}/download")
    assert dl2.status_code == 200
    assert dl2.content == VALID_PDF_BYTES

    detail = client.get(f"/api/v1/shares/{share_id}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["access_count"] == 2
    assert detail.json()["last_accessed_at"] is not None

    with session_factory() as db:
        logs = list(
            db.scalars(
                select(ActivityLog).where(
                    ActivityLog.user_id == uuid.UUID(owner_id),
                    ActivityLog.action == "share_downloaded",
                )
            )
        )
        assert len(logs) == 2


def test_invalid_token_and_expired_link_rejected(share_env) -> None:
    client, session_factory, storage = share_env
    headers, _ = _register(client, "expiry@example.com", "Expiry User")
    file_rec = _upload_pdf(client, storage, headers, "timed.pdf")

    # Invalid token rejected
    assert client.get("/api/v1/public/shares/cv_sh_does_not_exist").status_code == 404
    assert client.get("/api/v1/public/shares/cv_sh_does_not_exist/download").status_code == 404

    created = client.post(
        "/api/v1/shares",
        headers=headers,
        json={"file_id": file_rec["id"], "expires_in_minutes": 10},
    ).json()
    raw_token = created["share_token"]
    share_id = created["share"]["id"]

    # Force expiry timestamp into the past
    with session_factory() as db:
        row = db.scalar(select(Share).where(Share.id == uuid.UUID(share_id)))
        assert row is not None
        row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=5)
        db.commit()

    assert client.get(f"/api/v1/public/shares/{raw_token}").status_code == 410
    assert client.get(f"/api/v1/public/shares/{raw_token}/download").status_code == 410

    shares_list = client.get("/api/v1/shares", headers=headers).json()
    assert shares_list["items"][0]["status"] == "expired"


def test_immediate_revocation_blocks_subsequent_downloads(share_env) -> None:
    client, _, storage = share_env
    headers, _ = _register(client, "revoke@example.com", "Revoke User")
    file_rec = _upload_pdf(client, storage, headers, "revocable.pdf")

    created = client.post(
        "/api/v1/shares",
        headers=headers,
        json={"file_id": file_rec["id"], "expires_in_minutes": 60},
    ).json()
    raw_token = created["share_token"]
    share_id = created["share"]["id"]

    # Download succeeds before revocation
    assert client.get(f"/api/v1/public/shares/{raw_token}/download").status_code == 200

    # Immediate revocation
    revoked = client.delete(f"/api/v1/shares/{share_id}", headers=headers)
    assert revoked.status_code == 200
    assert revoked.json()["status"] == "revoked"

    # Immediate block on both info and streaming download
    assert client.get(f"/api/v1/public/shares/{raw_token}").status_code == 410
    assert client.get(f"/api/v1/public/shares/{raw_token}/download").status_code == 410


def test_deleted_underlying_file_blocks_share_access(share_env) -> None:
    client, _, storage = share_env
    headers, _ = _register(client, "delfile@example.com", "Delete File User")
    file_rec = _upload_pdf(client, storage, headers, "vanishing.pdf")

    created = client.post(
        "/api/v1/shares",
        headers=headers,
        json={"file_id": file_rec["id"], "expires_in_minutes": 60},
    ).json()
    raw_token = created["share_token"]

    assert client.delete(f"/api/v1/files/{file_rec['id']}", headers=headers).status_code == 200

    assert client.get(f"/api/v1/public/shares/{raw_token}").status_code == 404
    assert client.get(f"/api/v1/public/shares/{raw_token}/download").status_code == 404


def test_recipient_restriction_and_unauthorized_share_management(share_env) -> None:
    client, _, storage = share_env
    headers_owner, _ = _register(client, "owner-s@example.com", "Owner")
    headers_bob, _ = _register(client, "bob@example.com", "Bob Recipient")
    headers_charlie, _ = _register(client, "charlie@example.com", "Charlie Intruder")

    file_rec = _upload_pdf(client, storage, headers_owner, "bob-only.pdf")

    # Charlie cannot create a share for Owner's file
    unauth_create = client.post(
        "/api/v1/shares",
        headers=headers_charlie,
        json={"file_id": file_rec["id"], "expires_in_minutes": 60},
    )
    assert unauth_create.status_code == 404

    # Owner creates recipient-restricted share for Bob
    created = client.post(
        "/api/v1/shares",
        headers=headers_owner,
        json={
            "file_id": file_rec["id"],
            "expires_in_minutes": 60,
            "recipient_email": "  Bob@Example.Com ",
        },
    )
    assert created.status_code == 201
    share_id = created.json()["share"]["id"]
    raw_token = created.json()["share_token"]

    # Charlie cannot inspect or revoke Owner's share
    assert client.get("/api/v1/shares", headers=headers_charlie).json()["total"] == 0
    assert client.get(f"/api/v1/shares/{share_id}", headers=headers_charlie).status_code == 404
    assert client.delete(f"/api/v1/shares/{share_id}", headers=headers_charlie).status_code == 404

    # Anonymous access blocked (401)
    assert client.get(f"/api/v1/public/shares/{raw_token}").status_code == 401
    assert client.get(f"/api/v1/public/shares/{raw_token}/download").status_code == 401

    # Wrong authenticated user (Charlie) blocked (403)
    assert client.get(f"/api/v1/public/shares/{raw_token}", headers=headers_charlie).status_code == 403
    assert client.get(f"/api/v1/public/shares/{raw_token}/download", headers=headers_charlie).status_code == 403

    # Intended recipient (Bob) succeeds
    bob_info = client.get(f"/api/v1/public/shares/{raw_token}", headers=headers_bob)
    assert bob_info.status_code == 200
    assert bob_info.json()["recipient_restricted"] is True

    bob_dl = client.get(f"/api/v1/public/shares/{raw_token}/download", headers=headers_bob)
    assert bob_dl.status_code == 200
    assert bob_dl.content == VALID_PDF_BYTES
