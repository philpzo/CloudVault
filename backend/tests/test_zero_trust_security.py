"""Module 5 tests for zero-trust authorization, two-user isolation, IDOR, and security logs."""

import os
import uuid
from datetime import timedelta
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.api.deps import get_storage_adapter
from app.core.config import Settings, get_settings
from app.core.security import auth_rate_limiter, create_access_token
from app.database.session import get_db, reset_db_state
from app.main import create_app
from app.models import ActivityLog, User
from app.services.security_log_service import security_failure_tracker
from tests.test_files_upload import LocalS3ContractAdapter, VALID_PASSWORD, VALID_PDF_BYTES


@pytest.fixture()
def security_env(tmp_path: Path):
    """Provide migrated DB (0004), TestClient, and local S3 storage double."""
    db_path = tmp_path / "cloudvault_security_test.db"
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


def _register(client: TestClient, email: str, name: str) -> tuple[dict[str, str], str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"full_name": name, "email": email, "password": VALID_PASSWORD},
    )
    assert resp.status_code == 201
    data = resp.json()
    token = data["access_token"]
    return {"Authorization": f"Bearer {token}"}, data["user"]["id"], token


def _upload_pdf(
    client: TestClient,
    storage: LocalS3ContractAdapter,
    headers: dict[str, str],
    filename: str = "classified.pdf",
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


def test_two_user_zero_trust_isolation_and_unauthorized_share_blocked(security_env) -> None:
    client, session_factory, storage = security_env
    headers_a, user_a_id, _ = _register(client, "usera@example.com", "User A")
    headers_b, _, _ = _register(client, "userb@example.com", "User B")

    file_b = _upload_pdf(client, storage, headers_b, "user-b-secret.pdf")
    folder_a = client.post("/api/v1/folders", headers=headers_a, json={"name": "A-Folder"}).json()
    file_b_id = file_b["id"]

    # User A must not read, download, rename, delete, move, or share User B's file
    assert client.get(f"/api/v1/files/{file_b_id}", headers=headers_a).status_code == 404
    assert client.get(f"/api/v1/files/{file_b_id}/download-url", headers=headers_a).status_code == 404
    assert client.patch(f"/api/v1/files/{file_b_id}", headers=headers_a, json={"name": "stolen.pdf"}).status_code == 404
    assert client.patch(f"/api/v1/files/{file_b_id}", headers=headers_a, json={"folder_id": folder_a["id"]}).status_code == 404
    assert client.delete(f"/api/v1/files/{file_b_id}", headers=headers_a).status_code == 404
    assert client.post(f"/api/v1/permissions/files/{file_b_id}/authorize-share", headers=headers_a).status_code == 404
    assert client.post(
        f"/api/v1/permissions/files/{file_b_id}",
        headers=headers_a,
        json={"grantee_email": "usera@example.com", "action": "read"},
    ).status_code == 404

    # Verify denied access and suspicious repeated failures were recorded cleanly
    with session_factory() as db:
        denied_logs = list(
            db.scalars(
                select(ActivityLog).where(
                    ActivityLog.user_id == uuid.UUID(user_a_id),
                    ActivityLog.outcome == "denied",
                )
            )
        )
        assert len(denied_logs) >= 7

        alert_log = db.scalar(
            select(ActivityLog).where(
                ActivityLog.user_id == uuid.UUID(user_a_id),
                ActivityLog.action == "suspicious_repeated_failures",
                ActivityLog.outcome == "warning",
            )
        )
        assert alert_log is not None


def test_explicit_permission_grant_least_privilege_and_revocation(security_env) -> None:
    client, session_factory, storage = security_env
    headers_a, _, _ = _register(client, "grantee@example.com", "Grantee A")
    headers_b, _, _ = _register(client, "owner@example.com", "Owner B")

    file_b = _upload_pdf(client, storage, headers_b, "shared-brief.pdf")
    file_b_id = file_b["id"]

    # Owner B authorizes share and grants ONLY 'read' and 'download' to User A
    share_auth = client.post(
        f"/api/v1/permissions/files/{file_b_id}/authorize-share",
        headers=headers_b,
    )
    assert share_auth.status_code == 200
    assert share_auth.json()["authorized"] is True

    perm_read = client.post(
        f"/api/v1/permissions/files/{file_b_id}",
        headers=headers_b,
        json={"grantee_email": "grantee@example.com", "action": "read"},
    )
    assert perm_read.status_code == 201
    perm_dl = client.post(
        f"/api/v1/permissions/files/{file_b_id}",
        headers=headers_b,
        json={"grantee_email": "grantee@example.com", "action": "download"},
    )
    assert perm_dl.status_code == 201

    # User A can read & download, but is DENIED (403) for rename, move, delete, share
    assert client.get(f"/api/v1/files/{file_b_id}", headers=headers_a).status_code == 200
    assert client.get(f"/api/v1/files/{file_b_id}/download-url", headers=headers_a).status_code == 200
    assert client.patch(f"/api/v1/files/{file_b_id}", headers=headers_a, json={"name": "tamper.pdf"}).status_code == 403
    assert client.delete(f"/api/v1/files/{file_b_id}", headers=headers_a).status_code == 403
    assert client.post(f"/api/v1/permissions/files/{file_b_id}/authorize-share", headers=headers_a).status_code == 403

    # Owner B revokes 'download' and 'read'; User A is immediately denied again
    assert client.delete(f"/api/v1/permissions/{perm_dl.json()['id']}", headers=headers_b).status_code == 200
    assert client.get(f"/api/v1/files/{file_b_id}/download-url", headers=headers_a).status_code == 403
    assert client.delete(f"/api/v1/permissions/{perm_read.json()['id']}", headers=headers_b).status_code == 200
    assert client.get(f"/api/v1/files/{file_b_id}", headers=headers_a).status_code == 404

    with session_factory() as db:
        perm_events = list(
            db.scalars(
                select(ActivityLog).where(
                    ActivityLog.action.in_(["permission_granted", "permission_revoked"])
                )
            )
        )
        assert len(perm_events) >= 4


def test_missing_expired_invalid_tokens_and_altered_ids_rejected(security_env) -> None:
    client, session_factory, storage = security_env
    headers, user_id, raw_jwt = _register(client, "tokens@example.com", "Token User")
    file_rec = _upload_pdf(client, storage, headers, "doc.pdf")

    # Missing token
    assert client.get("/api/v1/files").status_code == 401
    assert client.get(f"/api/v1/files/{file_rec['id']}").status_code == 401
    assert client.get("/api/v1/folders").status_code == 401

    # Invalid token
    bad_headers = {"Authorization": "Bearer tampered.jwt.token"}
    assert client.get("/api/v1/files", headers=bad_headers).status_code == 401
    assert client.post("/api/v1/folders", headers=bad_headers, json={"name": "Test"}).status_code == 401

    # Expired token
    settings = get_settings()
    with session_factory() as db:
        user = db.scalar(select(User).where(User.id == uuid.UUID(user_id)))
        assert user is not None
        expired_jwt, _ = create_access_token(
            user_id=user.id,
            email=user.email,
            settings=settings,
            expires_delta=timedelta(seconds=-30),
        )
    expired_headers = {"Authorization": f"Bearer {expired_jwt}"}
    assert client.get("/api/v1/files", headers=expired_headers).status_code == 401

    # Altered / malformed and non-existent IDs
    assert client.get("/api/v1/files/not-a-valid-uuid", headers=headers).status_code == 422
    random_id = str(uuid.uuid4())
    assert client.get(f"/api/v1/files/{random_id}", headers=headers).status_code == 404

    # Forged owner_id or object_key rejected via strict extra="forbid"
    forged_upload = client.post(
        "/api/v1/files/upload-url",
        headers=headers,
        json={
            "filename": "doc.pdf",
            "content_type": "application/pdf",
            "size_bytes": 40,
            "owner_id": str(uuid.uuid4()),
            "object_key": "users/victim/override.pdf",
        },
    )
    assert forged_upload.status_code == 422

    # Ensure sensitive secrets never leak into ActivityLog details
    with session_factory() as db:
        all_logs = list(db.scalars(select(ActivityLog)))
        for entry in all_logs:
            assert VALID_PASSWORD not in entry.detail
            assert raw_jwt not in entry.detail


def test_direct_storage_access_and_presigned_ttl_limits(security_env) -> None:
    client, _, storage = security_env
    headers, _, _ = _register(client, "storage@example.com", "Storage User")
    uploaded = _upload_pdf(client, storage, headers, "private-storage.pdf")

    detail = client.get(f"/api/v1/files/{uploaded['id']}", headers=headers).json()
    assert storage.simulate_anonymous_public_get(detail["object_key"]) == 403

    # Presigned expiry bounds enforced
    with pytest.raises(ValidationError):
        Settings(PRESIGNED_DOWNLOAD_EXPIRE_SECONDS=3600)
