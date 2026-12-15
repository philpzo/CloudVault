"""Phase 4/5 real infrastructure integration tests (PostgreSQL, SILO S3, Redis, Celery worker).

Opt-in via CLOUDVAULT_RUN_LIVE_INFRA_TESTS=1 when local Docker services and Celery worker
are running. Uses real database, real S3-compatible storage, real Redis broker, and real
Celery worker without mocks, then cleans up dedicated test users and objects.
"""

import hashlib
import io
import os
import time
import uuid

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import delete, select

from app.adapters.storage import MinIOStorageAdapter
from app.core.config import get_settings
from app.core.security import (
    account_login_lockout,
    api_rate_limiter,
    auth_rate_limiter,
    public_share_rate_limiter,
)
from app.database.session import get_session_factory, reset_db_state
from app.main import create_app
from app.models import FileRecord, User
from app.services.security_log_service import security_failure_tracker
from app.workers.celery_app import build_celery_app

pytestmark = [
    pytest.mark.live_infra,
    pytest.mark.skipif(
        os.getenv("CLOUDVAULT_RUN_LIVE_INFRA_TESTS") != "1",
        reason="Set CLOUDVAULT_RUN_LIVE_INFRA_TESTS=1 to run live PostgreSQL/SILO/Redis/Celery tests.",
    ),
]

TEST_PASSWORD = "LiveInfra@Strong2026!"


def _make_png_bytes(width: int = 320, height: int = 240) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (width, height), color=(29, 78, 216))
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_real_postgres_silo_redis_and_celery_worker_e2e() -> None:
    """Exercise full upload, Celery worker processing, thumbnail, share, revocation, and cleanup."""
    get_settings.cache_clear()
    reset_db_state()
    auth_rate_limiter.reset()
    account_login_lockout.reset()
    public_share_rate_limiter.reset()
    api_rate_limiter.reset()
    security_failure_tracker.reset()

    settings = get_settings()
    storage = MinIOStorageAdapter(settings)
    storage.ensure_bucket_exists()

    suffix = uuid.uuid4().hex[:10]
    alice_email = f"live.alice.{suffix}@example.com"
    bob_email = f"live.bob.{suffix}@example.com"
    created_emails = [alice_email, bob_email]
    created_object_keys: list[str] = []

    app = create_app()
    session_factory = get_session_factory()

    try:
        with TestClient(app) as client:
            # 1. Verify API & PostgreSQL health
            assert client.get("/api/v1/health").status_code == 200
            db_health = client.get("/api/v1/health/db")
            assert db_health.status_code == 200
            assert db_health.json()["database"] == "connected"

            # 2. Register Alice & Bob in real PostgreSQL
            reg_alice = client.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Live Alice",
                    "email": alice_email,
                    "password": TEST_PASSWORD,
                },
            )
            assert reg_alice.status_code == 201
            alice_headers = {"Authorization": f"Bearer {reg_alice.json()['access_token']}"}

            reg_bob = client.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Live Bob",
                    "email": bob_email,
                    "password": TEST_PASSWORD,
                },
            )
            assert reg_bob.status_code == 201
            bob_headers = {"Authorization": f"Bearer {reg_bob.json()['access_token']}"}

            # 3. Verify real Celery worker is online via /jobs/worker-status
            ws_resp = client.get("/api/v1/jobs/worker-status", headers=alice_headers)
            assert ws_resp.status_code == 200
            ws_data = ws_resp.json()
            assert ws_data["celery_broker_configured"] is True
            assert ws_data["celery_worker_online"] is True, f"Celery worker offline: {ws_data}"
            assert ws_data["clamav_enabled"] is False
            assert ws_data["clamav_reachable"] is False

            # 4. Create nested folders and verify circular move prevention
            root_folder = client.post(
                "/api/v1/folders",
                json={"name": f"LiveRoot-{suffix}"},
                headers=alice_headers,
            )
            assert root_folder.status_code == 201
            root_id = root_folder.json()["id"]

            child_folder = client.post(
                "/api/v1/folders",
                json={"name": "SubFolder", "parent_id": root_id},
                headers=alice_headers,
            )
            assert child_folder.status_code == 201
            child_id = child_folder.json()["id"]

            cycle = client.patch(
                f"/api/v1/folders/{root_id}",
                json={"parent_id": child_id},
                headers=alice_headers,
            )
            assert cycle.status_code == 400

            # 5. Upload PNG directly to live SILO S3 via presigned PUT URL
            png_bytes = _make_png_bytes(320, 240)
            expected_sha256 = hashlib.sha256(png_bytes).hexdigest()

            init_resp = client.post(
                "/api/v1/files/upload-url",
                json={
                    "filename": "live-diagram.png",
                    "content_type": "image/png",
                    "size_bytes": len(png_bytes),
                    "folder_id": child_id,
                },
                headers=alice_headers,
            )
            assert init_resp.status_code == 200
            init_data = init_resp.json()
            file_id = init_data["file_id"]
            object_key = init_data["object_key"]
            created_object_keys.append(object_key)

            put_res = httpx.put(
                init_data["upload_url"],
                content=png_bytes,
                headers=init_data["required_headers"],
                timeout=10.0,
            )
            assert put_res.status_code in {200, 204}

            # Verify anonymous direct GET on SILO bucket is denied
            anon_s3 = httpx.get(
                f"http://{settings.MINIO_ENDPOINT}/{settings.MINIO_BUCKET_NAME}/{object_key}",
                timeout=10.0,
            )
            assert anon_s3.status_code in {401, 403}

            # 6. Complete upload -> queues real task onto Redis -> processed by Celery worker container
            comp_resp = client.post(
                "/api/v1/files/complete",
                json={"file_id": file_id},
                headers=alice_headers,
            )
            assert comp_resp.status_code == 200

            detail_data: dict | None = None
            deadline = time.monotonic() + 20.0
            while time.monotonic() < deadline:
                det = client.get(f"/api/v1/files/{file_id}", headers=alice_headers)
                assert det.status_code == 200
                candidate = det.json()
                if candidate["processing_status"] in {"completed", "failed", "unavailable"}:
                    detail_data = candidate
                    break
                time.sleep(0.4)

            assert detail_data is not None, "Timed out waiting for Celery worker completion"
            assert detail_data["processing_status"] == "completed"
            assert detail_data["scan_status"] == "unavailable"
            assert detail_data["sha256_checksum"] == expected_sha256
            assert detail_data["image_width"] == 320
            assert detail_data["image_height"] == 240
            assert detail_data["thumbnail_available"] is True
            assert detail_data["storage_exists"] is True

            with session_factory() as db:
                db_rec = db.scalar(select(FileRecord).where(FileRecord.id == uuid.UUID(file_id)))
                assert db_rec is not None
                if db_rec.thumbnail_object_key:
                    created_object_keys.append(db_rec.thumbnail_object_key)

            # 7. Verify thumbnail stream and presigned download checksum
            thumb_resp = client.get(f"/api/v1/files/{file_id}/thumbnail", headers=alice_headers)
            assert thumb_resp.status_code == 200
            with Image.open(io.BytesIO(thumb_resp.content)) as thumb_img:
                assert max(thumb_img.size) <= 256

            dl_url_resp = client.get(f"/api/v1/files/{file_id}/download-url", headers=alice_headers)
            assert dl_url_resp.status_code == 200
            dl_bytes = httpx.get(dl_url_resp.json()["download_url"], timeout=10.0)
            assert dl_bytes.status_code == 200
            assert hashlib.sha256(dl_bytes.content).hexdigest() == expected_sha256

            # 8. Cross-user IDOR isolation (Bob cannot access Alice's file or folder)
            assert client.get(f"/api/v1/files/{file_id}", headers=bob_headers).status_code == 404
            assert client.get(f"/api/v1/folders/{child_id}", headers=bob_headers).status_code == 404

            # 9. Share creation, anonymous access, and immediate revocation
            share_resp = client.post(
                "/api/v1/shares",
                json={"file_id": file_id, "expires_in_minutes": 60},
                headers=alice_headers,
            )
            assert share_resp.status_code == 201
            share_token = share_resp.json()["share_token"]
            share_id = share_resp.json()["share"]["id"]

            pub_info = client.get(f"/api/v1/public/shares/{share_token}")
            assert pub_info.status_code == 200
            pub_dl = client.get(f"/api/v1/public/shares/{share_token}/download")
            assert pub_dl.status_code == 200
            assert hashlib.sha256(pub_dl.content).hexdigest() == expected_sha256

            rev_resp = client.delete(f"/api/v1/shares/{share_id}", headers=alice_headers)
            assert rev_resp.status_code == 200
            assert client.get(f"/api/v1/public/shares/{share_token}").status_code == 410
            assert client.get(f"/api/v1/public/shares/{share_token}/download").status_code == 410

            # 10. Dashboard & Activity verification
            summary = client.get("/api/v1/dashboard/summary", headers=alice_headers)
            assert summary.status_code == 200
            s_json = summary.json()
            assert s_json["total_files"] >= 1
            assert s_json["total_folders"] >= 2
            assert s_json["revoked_shares"] >= 1

            # 11. Real Celery maintenance task invocation
            live_celery = build_celery_app(settings)
            maint_res = live_celery.send_task("cloudvault.cleanup_expired_shares")
            assert maint_res.get(timeout=10) == {"expired_marked": 0}
    finally:
        for obj_key in created_object_keys:
            try:
                storage.delete_object(obj_key)
            except Exception:
                pass
        with session_factory() as db:
            db.execute(delete(User).where(User.email.in_(created_emails)))
            db.commit()
        reset_db_state()
        get_settings.cache_clear()
