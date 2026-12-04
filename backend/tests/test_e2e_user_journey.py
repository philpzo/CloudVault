"""Module 10 complete 20-step End-to-End integration and restart-persistence test."""

from pathlib import Path
import uuid

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.api.deps import get_storage_adapter
from app.core.config import get_settings
from app.core.security import (
    account_login_lockout,
    api_rate_limiter,
    auth_rate_limiter,
    public_share_rate_limiter,
)
from app.database.session import get_db, reset_db_state
from app.main import create_app
from app.models import ActivityLog, FileRecord, Folder, Share, StorageQuota, User
from app.services.security_log_service import security_failure_tracker
from app.workers import tasks as worker_tasks
from tests.test_files_upload import LocalS3ContractAdapter, VALID_PASSWORD, VALID_PDF_BYTES


def _reset_limiters() -> None:
    auth_rate_limiter.reset()
    account_login_lockout.reset()
    public_share_rate_limiter.reset()
    api_rate_limiter.reset()
    security_failure_tracker.reset()


@pytest.fixture()
def e2e_stack(tmp_path: Path, monkeypatch):
    """Build migrated DB, shared S3-contract adapter, and app factory simulating restarts."""
    db_path = tmp_path / "cloudvault_e2e.db"
    db_url = f"sqlite:///{db_path.as_posix()}"

    monkeypatch.setenv("DATABASE_URL", db_url)
    monkeypatch.setenv("CELERY_TASK_ALWAYS_EAGER", "true")
    monkeypatch.setenv("CLAMAV_ENABLED", "false")
    get_settings.cache_clear()
    reset_db_state()
    _reset_limiters()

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

    storage = LocalS3ContractAdapter()
    monkeypatch.setattr(worker_tasks, "get_worker_storage_adapter", lambda: storage)

    def _override_get_db():
        session = testing_session_local()
        try:
            yield session
        finally:
            session.close()

    def _new_app() -> TestClient:
        application = create_app()
        application.dependency_overrides[get_db] = _override_get_db
        application.dependency_overrides[get_storage_adapter] = lambda: storage
        return TestClient(application)

    yield _new_app, testing_session_local, storage

    engine.dispose()
    reset_db_state()
    _reset_limiters()
    get_settings.cache_clear()


def test_complete_20_step_e2e_user_journey_and_restart_persistence(e2e_stack) -> None:
    """Execute the full Module 10 20-step user journey plus backend restart persistence."""
    new_client, session_local, storage = e2e_stack

    with new_client() as client_a, new_client() as client_anon, new_client() as client_b:
        # 1. Open CloudVault (API health & DB readiness)
        health = client_a.get("/api/v1/health")
        assert health.status_code == 200
        assert health.json()["status"] == "healthy"
        db_health = client_a.get("/api/v1/health/db")
        assert db_health.status_code == 200
        assert db_health.json()["database"] == "connected"

        # 2. Register User A
        reg_a = client_a.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Alice Primary",
                "email": "alice.e2e@example.com",
                "password": VALID_PASSWORD,
            },
        )
        assert reg_a.status_code == 201
        user_a_id = reg_a.json()["user"]["id"]

        # 3. Log in as User A
        login_a = client_a.post(
            "/api/v1/auth/login",
            json={"email": "alice.e2e@example.com", "password": VALID_PASSWORD},
        )
        assert login_a.status_code == 200
        headers_a = {"Authorization": f"Bearer {login_a.json()['access_token']}"}

        # 4. Create nested folders (RootFolder -> ChildFolder)
        folder_root = client_a.post(
            "/api/v1/folders",
            json={"name": "ClientProjects"},
            headers=headers_a,
        )
        assert folder_root.status_code == 201
        root_folder_id = folder_root.json()["id"]

        folder_child = client_a.post(
            "/api/v1/folders",
            json={"name": "Q4Contracts", "parent_id": root_folder_id},
            headers=headers_a,
        )
        assert folder_child.status_code == 201
        child_folder_id = folder_child.json()["id"]

        # 5. Upload a PDF into Q4Contracts
        init_up = client_a.post(
            "/api/v1/files/upload-url",
            json={
                "filename": "contract-draft.pdf",
                "content_type": "application/pdf",
                "size_bytes": len(VALID_PDF_BYTES),
                "folder_id": child_folder_id,
            },
            headers=headers_a,
        )
        assert init_up.status_code == 200
        up_data = init_up.json()
        assert (
            storage.simulate_client_put(
                upload_url=up_data["upload_url"],
                content_type="application/pdf",
                body=VALID_PDF_BYTES,
            )
            == 200
        )

        comp_up = client_a.post(
            "/api/v1/files/complete",
            json={"file_id": up_data["file_id"]},
            headers=headers_a,
        )
        assert comp_up.status_code == 200
        file_id = comp_up.json()["id"]
        assert comp_up.json()["processing_status"] == "completed"
        assert comp_up.json()["scan_status"] == "unavailable"

        # 6. Verify the file in MinIO / private storage
        assert storage.object_exists(up_data["object_key"])
        obj_meta = storage.get_object_metadata(up_data["object_key"])
        assert obj_meta is not None
        assert obj_meta.size_bytes == len(VALID_PDF_BYTES)
        assert storage.simulate_anonymous_public_get(up_data["object_key"]) == 403

        # 7. Verify metadata in PostgreSQL/database
        with session_local() as db:
            db_file = db.scalar(select(FileRecord).where(FileRecord.id == uuid.UUID(file_id)))
            assert db_file is not None
            assert db_file.status == "active"
            assert db_file.folder_id == uuid.UUID(child_folder_id)
            assert db_file.sha256_checksum is not None
            db_quota = db.scalar(
                select(StorageQuota).where(StorageQuota.user_id == uuid.UUID(user_a_id))
            )
            assert db_quota is not None
            assert db_quota.used_storage_bytes == len(VALID_PDF_BYTES)

        # 8. Download the file (signed download URL)
        dl_url_resp = client_a.get(
            f"/api/v1/files/{file_id}/download-url",
            headers=headers_a,
        )
        assert dl_url_resp.status_code == 200
        assert up_data["object_key"] in dl_url_resp.json()["download_url"]

        # 9. Rename the file
        rename_resp = client_a.patch(
            f"/api/v1/files/{file_id}",
            json={"name": "contract-final.pdf"},
            headers=headers_a,
        )
        assert rename_resp.status_code == 200
        assert rename_resp.json()["original_filename"] == "contract-final.pdf"

        # 10. Move the file to parent folder
        move_resp = client_a.patch(
            f"/api/v1/files/{file_id}",
            json={"folder_id": root_folder_id},
            headers=headers_a,
        )
        assert move_resp.status_code == 200
        assert move_resp.json()["folder_id"] == root_folder_id

        # 11. Create a sharing link
        share_create = client_a.post(
            "/api/v1/shares",
            json={"file_id": file_id, "expires_in_minutes": 1440},
            headers=headers_a,
        )
        assert share_create.status_code == 201
        raw_share_token = share_create.json()["share_token"]
        share_id = share_create.json()["share"]["id"]

        # 12. Open & download link in a separate unauthenticated browser session
        pub_info = client_anon.get(f"/api/v1/public/shares/{raw_share_token}")
        assert pub_info.status_code == 200
        assert pub_info.json()["filename"] == "contract-final.pdf"

        pub_dl = client_anon.get(f"/api/v1/public/shares/{raw_share_token}/download")
        assert pub_dl.status_code == 200
        assert pub_dl.content == VALID_PDF_BYTES
        assert pub_dl.headers["X-Content-Type-Options"] == "nosniff"
        assert pub_dl.headers["Cache-Control"] == "no-store"

        # 13. Revoke the share immediately
        revoke_resp = client_a.delete(f"/api/v1/shares/{share_id}", headers=headers_a)
        assert revoke_resp.status_code == 200
        assert revoke_resp.json()["status"] == "revoked"

        # 14. Verify revoked access is denied
        assert client_anon.get(f"/api/v1/public/shares/{raw_share_token}").status_code == 410
        assert (
            client_anon.get(f"/api/v1/public/shares/{raw_share_token}/download").status_code
            == 410
        )

        # 15. Log out User A and verify refresh token cannot be used afterward
        csrf_a = client_a.cookies.get("cloudvault_csrf_token") or ""
        logout_a = client_a.post(
            "/api/v1/auth/logout",
            headers={**headers_a, "X-CSRF-Token": csrf_a},
        )
        assert logout_a.status_code == 200
        assert (
            client_a.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": csrf_a}).status_code
            == 401
        )

        # 16. Register User B
        reg_b = client_b.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Bob Outsider",
                "email": "bob.e2e@example.com",
                "password": VALID_PASSWORD,
            },
        )
        assert reg_b.status_code == 201

        # 17. Log in as User B
        login_b = client_b.post(
            "/api/v1/auth/login",
            json={"email": "bob.e2e@example.com", "password": VALID_PASSWORD},
        )
        assert login_b.status_code == 200
        headers_b = {"Authorization": f"Bearer {login_b.json()['access_token']}"}

        # 18 & 19. Attempt to access User A's private file, folder, and share -> denied
        assert client_b.get(f"/api/v1/files/{file_id}", headers=headers_b).status_code == 404
        assert (
            client_b.get(f"/api/v1/files/{file_id}/download-url", headers=headers_b).status_code
            == 404
        )
        assert (
            client_b.get(f"/api/v1/folders/{root_folder_id}", headers=headers_b).status_code
            == 404
        )
        assert client_b.get(f"/api/v1/shares/{share_id}", headers=headers_b).status_code == 404

        # 20. Verify User B cannot alter User A's files/folders/shares
        assert (
            client_b.patch(
                f"/api/v1/files/{file_id}",
                json={"name": "tampered.pdf"},
                headers=headers_b,
            ).status_code
            == 404
        )
        assert client_b.delete(f"/api/v1/files/{file_id}", headers=headers_b).status_code == 404
        assert (
            client_b.patch(
                f"/api/v1/folders/{root_folder_id}",
                json={"name": "HijackedFolder"},
                headers=headers_b,
            ).status_code
            == 404
        )
        assert client_b.delete(f"/api/v1/shares/{share_id}", headers=headers_b).status_code == 404

    # Part D: Application Restart Persistence check using a brand-new FastAPI app instance
    with new_client() as restarted_client:
        login_after_restart = restarted_client.post(
            "/api/v1/auth/login",
            json={"email": "alice.e2e@example.com", "password": VALID_PASSWORD},
        )
        assert login_after_restart.status_code == 200
        restarted_headers = {
            "Authorization": f"Bearer {login_after_restart.json()['access_token']}"
        }

        summary = restarted_client.get(
            "/api/v1/dashboard/summary", headers=restarted_headers
        ).json()
        assert summary["total_files"] == 1
        assert summary["total_folders"] == 2
        assert summary["storage_used_bytes"] == len(VALID_PDF_BYTES)
        assert summary["revoked_shares"] == 1

        # Confirm User B's tampering never altered User A's file
        file_detail = restarted_client.get(
            f"/api/v1/files/{file_id}", headers=restarted_headers
        )
        assert file_detail.status_code == 200
        assert file_detail.json()["original_filename"] == "contract-final.pdf"
        assert file_detail.json()["folder_id"] == root_folder_id

        # Confirm audit log recorded the full lifecycle
        activity = restarted_client.get(
            "/api/v1/activity?page_size=50", headers=restarted_headers
        ).json()
        recorded_actions = {item["action"] for item in activity["items"]}
        assert {
            "user_registered",
            "login_success",
            "folder_created",
            "file_uploaded",
            "file_processed",
            "file_download_url_issued",
            "file_renamed",
            "file_moved",
            "share_created",
            "share_revoked",
            "logout",
        } <= recorded_actions
