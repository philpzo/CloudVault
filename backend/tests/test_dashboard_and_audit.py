"""Module 7 tests for dashboard analytics, audit logging, and storage quota integrity."""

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
from app.models import ActivityLog, Share, StorageQuota
from app.services.security_log_service import security_failure_tracker
from tests.test_files_upload import (
    LocalS3ContractAdapter,
    VALID_PASSWORD,
    VALID_PDF_BYTES,
    VALID_PNG_BYTES,
)


@pytest.fixture()
def audit_env(tmp_path: Path):
    """Provide migrated SQLite DB, TestClient, and local S3 adapter."""
    db_path = tmp_path / "cloudvault_dashboard_audit.db"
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


def _upload_file(
    client: TestClient,
    storage: LocalS3ContractAdapter,
    headers: dict[str, str],
    *,
    filename: str,
    content_type: str,
    payload: bytes,
    folder_id: str | None = None,
) -> dict:
    init_body: dict = {
        "filename": filename,
        "content_type": content_type,
        "size_bytes": len(payload),
    }
    if folder_id is not None:
        init_body["folder_id"] = folder_id

    init = client.post("/api/v1/files/upload-url", json=init_body, headers=headers)
    assert init.status_code == 200
    init_data = init.json()
    assert (
        storage.simulate_client_put(
            upload_url=init_data["upload_url"],
            content_type=content_type,
            body=payload,
        )
        == 200
    )

    complete = client.post(
        "/api/v1/files/complete",
        json={"file_id": init_data["file_id"]},
        headers=headers,
    )
    assert complete.status_code == 200
    return complete.json()


def test_dashboard_summary_recent_files_and_storage_analytics(audit_env) -> None:
    """Dashboard metrics and category breakdowns reflect exact database records."""
    client, session_local, storage = audit_env
    headers, _ = _register(client, "alice@example.com", "Alice Security")

    folder_resp = client.post(
        "/api/v1/folders",
        json={"name": "Contracts"},
        headers=headers,
    )
    assert folder_resp.status_code == 201
    folder_id = folder_resp.json()["id"]

    pdf_file = _upload_file(
        client,
        storage,
        headers,
        filename="contract.pdf",
        content_type="application/pdf",
        payload=VALID_PDF_BYTES,
        folder_id=folder_id,
    )
    png_file = _upload_file(
        client,
        storage,
        headers,
        filename="diagram.png",
        content_type="image/png",
        payload=VALID_PNG_BYTES,
    )

    # Trigger download URL issuance for recent_downloads_count
    dl_resp = client.get(f"/api/v1/files/{pdf_file['id']}/download-url", headers=headers)
    assert dl_resp.status_code == 200

    # Create active, revoked, and expired shares
    s_active = client.post(
        "/api/v1/shares",
        json={"file_id": pdf_file["id"], "expires_in_minutes": 1440},
        headers=headers,
    )
    assert s_active.status_code == 201

    s_revoked = client.post(
        "/api/v1/shares",
        json={"file_id": png_file["id"], "expires_in_minutes": 1440},
        headers=headers,
    )
    assert s_revoked.status_code == 201
    rev_id = s_revoked.json()["share"]["id"]
    assert client.delete(f"/api/v1/shares/{rev_id}", headers=headers).status_code == 200

    s_expired = client.post(
        "/api/v1/shares",
        json={"file_id": pdf_file["id"], "expires_in_minutes": 60},
        headers=headers,
    )
    assert s_expired.status_code == 201
    exp_id = uuid.UUID(s_expired.json()["share"]["id"])
    with session_local() as db:
        exp_row = db.scalar(select(Share).where(Share.id == exp_id))
        assert exp_row is not None
        exp_row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=10)
        db.commit()

    summary_resp = client.get("/api/v1/dashboard/summary", headers=headers)
    assert summary_resp.status_code == 200
    summary = summary_resp.json()

    expected_used = len(VALID_PDF_BYTES) + len(VALID_PNG_BYTES)
    assert summary["total_files"] == 2
    assert summary["total_folders"] == 1
    assert summary["storage_used_bytes"] == expected_used
    assert summary["storage_max_bytes"] > expected_used
    assert (
        summary["storage_available_bytes"]
        == summary["storage_max_bytes"] - summary["storage_used_bytes"]
    )
    assert summary["active_shares"] == 1
    assert summary["expired_shares"] == 1
    assert summary["revoked_shares"] == 1
    assert summary["recent_uploads_count"] == 2
    assert summary["recent_downloads_count"] == 1
    assert len(summary["recent_activity"]) >= 1

    storage_resp = client.get("/api/v1/dashboard/storage", headers=headers)
    assert storage_resp.status_code == 200
    storage_data = storage_resp.json()
    assert storage_data["used_bytes"] == expected_used
    cat_map = {c["category"]: c for c in storage_data["categories"]}
    assert cat_map["documents"]["file_count"] == 1
    assert cat_map["documents"]["total_bytes"] == len(VALID_PDF_BYTES)
    assert cat_map["images"]["file_count"] == 1
    assert cat_map["images"]["total_bytes"] == len(VALID_PNG_BYTES)
    assert cat_map["archives"]["file_count"] == 0
    assert cat_map["code"]["file_count"] == 0

    recent_resp = client.get("/api/v1/dashboard/recent-files?limit=1", headers=headers)
    assert recent_resp.status_code == 200
    recent_items = recent_resp.json()["items"]
    assert len(recent_items) == 1
    assert recent_items[0]["id"] == png_file["id"]


def test_dashboard_and_activity_strict_user_isolation(audit_env) -> None:
    """Dashboard metrics and activity logs never leak across user accounts."""
    client, _, storage = audit_env
    alice_headers, _ = _register(client, "alice.iso@example.com", "Alice Iso")
    bob_headers, _ = _register(client, "bob.iso@example.com", "Bob Iso")

    alice_folder = client.post(
        "/api/v1/folders",
        json={"name": "AlicePrivate"},
        headers=alice_headers,
    ).json()
    alice_file = _upload_file(
        client,
        storage,
        alice_headers,
        filename="secret.pdf",
        content_type="application/pdf",
        payload=VALID_PDF_BYTES,
        folder_id=alice_folder["id"],
    )

    # Bob tries to download Alice's file -> denied (404 IDOR concealment) + recorded on Bob's security log
    denied = client.get(
        f"/api/v1/files/{alice_file['id']}/download-url",
        headers=bob_headers,
    )
    assert denied.status_code == 404

    bob_summary = client.get("/api/v1/dashboard/summary", headers=bob_headers).json()
    assert bob_summary["total_files"] == 0
    assert bob_summary["total_folders"] == 0
    assert bob_summary["storage_used_bytes"] == 0
    assert bob_summary["security_alerts_count"] >= 1

    bob_recent = client.get("/api/v1/dashboard/recent-files", headers=bob_headers).json()
    assert bob_recent["items"] == []

    bob_activity = client.get("/api/v1/activity", headers=bob_headers).json()
    assert all("secret.pdf" not in item["detail"] for item in bob_activity["items"])
    assert any(item["outcome"] == "denied" for item in bob_activity["items"])

    # Unauthenticated calls must be rejected
    assert client.get("/api/v1/dashboard/summary").status_code == 401
    assert client.get("/api/v1/dashboard/storage").status_code == 401
    assert client.get("/api/v1/dashboard/recent-files").status_code == 401
    assert client.get("/api/v1/activity").status_code == 401


def test_audit_lifecycle_filters_and_no_secret_leakage(audit_env) -> None:
    """Auth, file, folder, and share lifecycle actions log cleanly without exposing secrets."""
    client, session_local, storage = audit_env
    headers, user_id = _register(client, "audit.user@example.com", "Audit User")

    # Failed login + successful login + cookie-verified logout
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "audit.user@example.com", "password": "WrongPassword999!"},
    )
    assert bad_login.status_code == 401

    good_login = client.post(
        "/api/v1/auth/login",
        json={"email": "audit.user@example.com", "password": VALID_PASSWORD},
    )
    assert good_login.status_code == 200
    login_data = good_login.json()
    auth_headers = {"Authorization": f"Bearer {login_data['access_token']}"}
    csrf_cookie = client.cookies.get("cloudvault_csrf_token")
    refresh_cookie = client.cookies.get("cloudvault_refresh_token") or ""
    assert csrf_cookie

    logout = client.post(
        "/api/v1/auth/logout",
        headers={**auth_headers, "X-CSRF-Token": csrf_cookie},
    )
    assert logout.status_code == 200

    # Folder create + rename + move
    f1 = client.post("/api/v1/folders", json={"name": "RootA"}, headers=headers).json()
    f2 = client.post("/api/v1/folders", json={"name": "RootB"}, headers=headers).json()
    assert (
        client.patch(
            f"/api/v1/folders/{f1['id']}",
            json={"name": "RootARenamed"},
            headers=headers,
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/v1/folders/{f1['id']}",
            json={"parent_id": f2["id"]},
            headers=headers,
        ).status_code
        == 200
    )

    # File upload + rename + move + share + revoke + delete
    uploaded = _upload_file(
        client,
        storage,
        headers,
        filename="notes.pdf",
        content_type="application/pdf",
        payload=VALID_PDF_BYTES,
    )
    assert (
        client.patch(
            f"/api/v1/files/{uploaded['id']}",
            json={"name": "notes-final.pdf"},
            headers=headers,
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/v1/files/{uploaded['id']}",
            json={"folder_id": f1["id"]},
            headers=headers,
        ).status_code
        == 200
    )
    share_resp = client.post(
        "/api/v1/shares",
        json={"file_id": uploaded["id"], "expires_in_minutes": 1440},
        headers=headers,
    )
    assert share_resp.status_code == 201
    share_payload = share_resp.json()
    raw_share_token = share_payload["share_token"]

    assert (
        client.delete(
            f"/api/v1/shares/{share_payload['share']['id']}",
            headers=headers,
        ).status_code
        == 200
    )
    assert client.delete(f"/api/v1/files/{uploaded['id']}", headers=headers).status_code == 200

    # Check filters & pagination on GET /api/v1/activity
    auth_events = client.get("/api/v1/activity?category=auth&page_size=20", headers=headers).json()
    auth_actions = {item["action"] for item in auth_events["items"]}
    assert {"user_registered", "login_failed", "login_success", "logout"} <= auth_actions

    denied_events = client.get("/api/v1/activity?outcome=denied", headers=headers).json()
    assert any(item["action"] == "login_failed" for item in denied_events["items"])

    search_events = client.get(
        "/api/v1/activity?search=notes-final.pdf", headers=headers
    ).json()
    assert search_events["total"] >= 1

    paged = client.get("/api/v1/activity?page=1&page_size=3", headers=headers).json()
    assert len(paged["items"]) == 3
    assert paged["total_pages"] >= 2

    # Ensure no sensitive values appear in any persisted audit row
    with session_local() as db:
        all_logs = list(
            db.scalars(select(ActivityLog).where(ActivityLog.user_id == uuid.UUID(user_id)))
        )
        actions = {log.action for log in all_logs}
        assert {
            "user_registered",
            "login_failed",
            "login_success",
            "logout",
            "folder_created",
            "folder_renamed",
            "folder_moved",
            "file_uploaded",
            "file_renamed",
            "file_moved",
            "share_created",
            "share_revoked",
            "file_deleted",
        } <= actions

        for log in all_logs:
            assert VALID_PASSWORD not in log.detail
            assert "WrongPassword999!" not in log.detail
            assert raw_share_token not in log.detail
            if refresh_cookie:
                assert refresh_cookie not in log.detail
            assert login_data["access_token"] not in log.detail


def test_quota_integrity_no_double_count_on_duplicate_complete_or_delete(audit_env) -> None:
    """Duplicate complete or duplicate delete operations do not corrupt StorageQuota."""
    client, session_local, storage = audit_env
    headers, user_id = _register(client, "quota.user@example.com", "Quota Guard")

    init = client.post(
        "/api/v1/files/upload-url",
        json={
            "filename": "archive.pdf",
            "content_type": "application/pdf",
            "size_bytes": len(VALID_PDF_BYTES),
        },
        headers=headers,
    )
    assert init.status_code == 200
    file_id = init.json()["file_id"]
    assert (
        storage.simulate_client_put(
            upload_url=init.json()["upload_url"],
            content_type="application/pdf",
            body=VALID_PDF_BYTES,
        )
        == 200
    )

    first_complete = client.post(
        "/api/v1/files/complete",
        json={"file_id": file_id},
        headers=headers,
    )
    assert first_complete.status_code == 200

    second_complete = client.post(
        "/api/v1/files/complete",
        json={"file_id": file_id},
        headers=headers,
    )
    assert second_complete.status_code == 409

    with session_local() as db:
        quota = db.scalar(select(StorageQuota).where(StorageQuota.user_id == uuid.UUID(user_id)))
        assert quota is not None
        assert quota.used_storage_bytes == len(VALID_PDF_BYTES)

    first_delete = client.delete(f"/api/v1/files/{file_id}", headers=headers)
    assert first_delete.status_code == 200
    second_delete = client.delete(f"/api/v1/files/{file_id}", headers=headers)
    assert second_delete.status_code == 404

    with session_local() as db:
        quota = db.scalar(select(StorageQuota).where(StorageQuota.user_id == uuid.UUID(user_id)))
        assert quota is not None
        assert quota.used_storage_bytes == 0

    summary = client.get("/api/v1/dashboard/summary", headers=headers).json()
    assert summary["storage_used_bytes"] == 0
    assert summary["total_files"] == 0
