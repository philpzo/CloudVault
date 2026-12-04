"""Module 8 tests for Celery background jobs, thumbnails, retries, quarantine, and idempotency."""

import io
import os
import socket
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from alembic import command
from alembic.config import Config
from celery.exceptions import Retry
from fastapi.testclient import TestClient
from PIL import Image
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.adapters.storage import StorageAdapterError
from app.api.deps import get_storage_adapter
from app.core.config import get_settings
from app.core.security import auth_rate_limiter
from app.database.session import get_db, reset_db_state
from app.main import create_app
from app.models import ActivityLog, FileRecord, Share, StorageQuota
from app.services.malware_service import MalwareScanResult
from app.services.processing_service import (
    cleanup_all_incomplete_uploads,
    cleanup_expired_shares_batch,
    inspect_and_process_file,
    reconcile_all_users_storage,
)
from app.services.security_log_service import security_failure_tracker
from app.workers import tasks as worker_tasks
from tests.test_files_upload import LocalS3ContractAdapter, VALID_PASSWORD, VALID_PDF_BYTES


def _make_png_bytes(width: int = 400, height: int = 300) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (width, height), color=(37, 99, 235))
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture()
def jobs_env(tmp_path: Path, monkeypatch):
    """Provide migrated SQLite DB, TestClient, and local S3 storage double."""
    db_path = tmp_path / "cloudvault_jobs_test.db"
    db_url = f"sqlite:///{db_path.as_posix()}"

    monkeypatch.setenv("DATABASE_URL", db_url)
    monkeypatch.setenv("CELERY_TASK_ALWAYS_EAGER", "false")
    monkeypatch.setenv("CLAMAV_ENABLED", "false")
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
    monkeypatch.setattr(worker_tasks, "get_worker_storage_adapter", lambda: storage)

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
) -> dict:
    init = client.post(
        "/api/v1/files/upload-url",
        json={
            "filename": filename,
            "content_type": content_type,
            "size_bytes": len(payload),
        },
        headers=headers,
    )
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
    comp = client.post(
        "/api/v1/files/complete",
        json={"file_id": init_data["file_id"]},
        headers=headers,
    )
    assert comp.status_code == 200
    return comp.json()


def test_eager_task_processing_thumbnail_checksum_and_honest_clamav_unavailable(
    jobs_env, monkeypatch
) -> None:
    """Eager Celery processing inspects PNG, makes thumbnail, computes SHA-256, and never fakes clean when ClamAV is absent."""
    client, _, storage = jobs_env
    monkeypatch.setenv("CELERY_TASK_ALWAYS_EAGER", "true")
    monkeypatch.setenv("CLAMAV_ENABLED", "false")
    get_settings.cache_clear()

    headers, _ = _register(client, "proc.user@example.com", "Image Processor")
    png_payload = _make_png_bytes(420, 280)
    completed = _upload_file(
        client,
        storage,
        headers,
        filename="preview-banner.png",
        content_type="image/png",
        payload=png_payload,
    )

    assert completed["processing_status"] == "completed"
    # ClamAV not installed/enabled -> MUST be 'unavailable', never 'clean'
    assert completed["scan_status"] == "unavailable"
    assert completed["processing_attempts"] == 1
    assert completed["sha256_checksum"] is not None
    assert len(completed["sha256_checksum"]) == 64
    assert completed["image_width"] == 420
    assert completed["image_height"] == 280
    assert completed["thumbnail_available"] is True

    thumb_resp = client.get(
        f"/api/v1/files/{completed['id']}/thumbnail",
        headers=headers,
    )
    assert thumb_resp.status_code == 200
    assert thumb_resp.headers["content-type"].startswith("image/png")
    with Image.open(io.BytesIO(thumb_resp.content)) as thumb_img:
        assert max(thumb_img.size) <= 256

    worker_status = client.get("/api/v1/jobs/worker-status", headers=headers).json()
    assert worker_status["clamav_enabled"] is False
    assert worker_status["clamav_reachable"] is False


def test_clamd_tcp_protocol_and_quarantine_blocks_all_downloads_and_shares(
    jobs_env, monkeypatch
) -> None:
    """Real ClamAV clamd INSTREAM protocol quarantines malware and blocks owner/public downloads."""
    client, session_local, storage = jobs_env
    headers, user_id = _register(client, "clamd.owner@example.com", "Clam Owner")
    uploaded = _upload_file(
        client,
        storage,
        headers,
        filename="payload.pdf",
        content_type="application/pdf",
        payload=VALID_PDF_BYTES,
    )

    # First create a share while active/unavailable, then simulate a clamd malware detection on reprocess
    share_resp = client.post(
        "/api/v1/shares",
        json={"file_id": uploaded["id"], "expires_in_minutes": 1440},
        headers=headers,
    )
    assert share_resp.status_code == 201
    share_token = share_resp.json()["share_token"]

    # Spin up local ephemeral TCP clamd-compatible mock server responding Eicar FOUND
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.bind(("127.0.0.1", 0))
    srv.listen(4)
    port = srv.getsockname()[1]

    def _serve_clamd() -> None:
        for _ in range(2):
            conn, _ = srv.accept()
            with conn:
                data = conn.recv(4096)
                if data.startswith(b"zPING"):
                    conn.sendall(b"PONG\x00")
                elif data.startswith(b"zINSTREAM"):
                    # Drain stream terminator
                    while b"\x00\x00\x00\x00" not in data[-4:]:
                        chunk = conn.recv(4096)
                        if not chunk:
                            break
                        data += chunk
                    conn.sendall(b"stream: Eicar-Signature FOUND\x00")

    t = threading.Thread(target=_serve_clamd, daemon=True)
    t.start()

    try:
        monkeypatch.setenv("CELERY_TASK_ALWAYS_EAGER", "true")
        monkeypatch.setenv("CLAMAV_ENABLED", "true")
        monkeypatch.setenv("CLAMAV_HOST", "127.0.0.1")
        monkeypatch.setenv("CLAMAV_PORT", str(port))
        get_settings.cache_clear()

        reproc = client.post(
            f"/api/v1/files/{uploaded['id']}/reprocess",
            headers=headers,
        )
        assert reproc.status_code == 200
        reproc_data = reproc.json()
        assert reproc_data["status"] == "quarantined"
        assert reproc_data["scan_status"] == "infected"
        assert "Eicar-Signature" in (reproc_data["processing_error"] or "")
    finally:
        t.join(timeout=2)
        srv.close()

    # Owner download blocked (403)
    dl_owner = client.get(
        f"/api/v1/files/{uploaded['id']}/download-url",
        headers=headers,
    )
    assert dl_owner.status_code == 403

    # New share creation blocked (409 state conflict on quarantined file)
    new_share = client.post(
        "/api/v1/shares",
        json={"file_id": uploaded["id"], "expires_in_minutes": 60},
        headers=headers,
    )
    assert new_share.status_code == 409

    # Existing public share blocked (403)
    pub_info = client.get(f"/api/v1/public/shares/{share_token}")
    assert pub_info.status_code == 403
    pub_dl = client.get(f"/api/v1/public/shares/{share_token}/download")
    assert pub_dl.status_code == 403

    with session_local() as db:
        quota = db.scalar(select(StorageQuota).where(StorageQuota.user_id == uuid.UUID(user_id)))
        assert quota is not None
        assert quota.used_storage_bytes == 0
        actions = {
            log.action
            for log in db.scalars(
                select(ActivityLog).where(ActivityLog.user_id == uuid.UUID(user_id))
            )
        }
        assert "malware_detected_quarantined" in actions
        assert "file_download_quarantined_denied" in actions


def test_file_access_blocked_while_scanning_is_pending_then_unlocked(
    jobs_env, monkeypatch
) -> None:
    """Downloads and shares are blocked while scan_status is pending/scanning, then unlocked cleanly."""
    client, session_local, storage = jobs_env
    headers, _ = _register(client, "pending.scan@example.com", "Pending Guard")

    # Simulate broker accepting task (queued -> scan_status=pending)
    class FakeAsyncResult:
        id = "celery-task-pending-1"

    monkeypatch.setattr(
        worker_tasks.process_uploaded_file_task,
        "apply_async",
        lambda *args, **kwargs: FakeAsyncResult(),
    )

    uploaded = _upload_file(
        client,
        storage,
        headers,
        filename="queued-doc.pdf",
        content_type="application/pdf",
        payload=VALID_PDF_BYTES,
    )
    assert uploaded["processing_status"] == "queued"
    assert uploaded["scan_status"] == "pending"

    # Owner download and sharing must both return 409 while pending scan
    assert (
        client.get(
            f"/api/v1/files/{uploaded['id']}/download-url",
            headers=headers,
        ).status_code
        == 409
    )
    assert (
        client.post(
            "/api/v1/shares",
            json={"file_id": uploaded["id"], "expires_in_minutes": 60},
            headers=headers,
        ).status_code
        == 409
    )

    # Complete scan with clean result -> downloads & sharing unlock
    with session_local() as db:
        res = inspect_and_process_file(
            db,
            storage=storage,
            file_id=uuid.UUID(uploaded["id"]),
            settings=get_settings(),
            scanner=lambda _chunks: MalwareScanResult(
                status="clean", scanner="clamd", detail="Clean test pass."
            ),
            task_id="celery-task-pending-1",
        )
        assert res["scan_status"] == "clean"

    assert (
        client.get(
            f"/api/v1/files/{uploaded['id']}/download-url",
            headers=headers,
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/shares",
            json={"file_id": uploaded["id"], "expires_in_minutes": 60},
            headers=headers,
        ).status_code
        == 201
    )


def test_task_failure_retry_and_idempotency_and_worker_unavailable(
    jobs_env, monkeypatch
) -> None:
    """Verify retry scheduling on transient errors, terminal failure logging, idempotency, and worker fallback."""
    client, session_local, storage = jobs_env

    # Worker unavailable when broker raises during upload complete
    def _broker_down(*args, **kwargs):
        raise ConnectionError("Redis connection refused")

    monkeypatch.setattr(
        worker_tasks.process_uploaded_file_task,
        "apply_async",
        _broker_down,
    )
    headers, user_id = _register(client, "retry.user@example.com", "Retry Tester")
    uploaded = _upload_file(
        client,
        storage,
        headers,
        filename="resilient.pdf",
        content_type="application/pdf",
        payload=VALID_PDF_BYTES,
    )
    assert uploaded["processing_status"] == "unavailable"
    assert uploaded["scan_status"] == "unavailable"
    assert "unavailable" in (uploaded["processing_error"] or "").lower()

    # Restore storage failure test: remove object temporarily and run Celery task retry check
    with session_local() as db:
        rec = db.scalar(select(FileRecord).where(FileRecord.id == uuid.UUID(uploaded["id"])))
        assert rec is not None
        obj_key = rec.object_key
    saved_obj = storage.objects.pop(obj_key)

    monkeypatch.setenv("CELERY_RETRY_BACKOFF_SECONDS", "5")
    monkeypatch.setenv("CELERY_TASK_MAX_RETRIES", "2")
    get_settings.cache_clear()

    retry_countdowns: list[int] = []
    orig_retry = worker_tasks.process_uploaded_file_task.retry

    def _spy_retry(*args, **kwargs):
        if "countdown" in kwargs:
            retry_countdowns.append(int(kwargs["countdown"]))
        return orig_retry(*args, **kwargs)

    monkeypatch.setattr(worker_tasks.process_uploaded_file_task, "retry", _spy_retry)

    # Exhausts 1 initial + 2 retries with exponential backoff [5s, 10s], then marks failed
    with pytest.raises(StorageAdapterError):
        worker_tasks.process_uploaded_file_task.apply(args=[uploaded["id"]]).get()

    assert retry_countdowns == [5, 10]

    detail = client.get(f"/api/v1/files/{uploaded['id']}", headers=headers).json()
    assert detail["processing_status"] == "failed"
    assert detail["processing_attempts"] == 3
    assert detail["processing_error"]

    # Put object back and execute eagerly via reprocess endpoint
    storage.objects[obj_key] = saved_obj
    monkeypatch.undo()
    monkeypatch.setattr(worker_tasks, "get_worker_storage_adapter", lambda: storage)
    monkeypatch.setenv("CELERY_TASK_ALWAYS_EAGER", "true")
    monkeypatch.setenv("CLAMAV_ENABLED", "false")
    get_settings.cache_clear()

    reproc = client.post(
        f"/api/v1/files/{uploaded['id']}/reprocess",
        headers=headers,
    )
    assert reproc.status_code == 200
    assert reproc.json()["processing_status"] == "completed"
    attempts_after_first = reproc.json()["processing_attempts"]

    # Duplicate/idempotent execution must skip without bumping attempts
    with session_local() as db:
        dup_res = inspect_and_process_file(
            db,
            storage=storage,
            file_id=uuid.UUID(uploaded["id"]),
            settings=get_settings(),
            task_id="dup-task-id",
            force=False,
        )
        assert dup_res["status"] == "skipped"
        assert dup_res["reason"] == "already_processed"

    after_dup = client.get(f"/api/v1/files/{uploaded['id']}", headers=headers).json()
    assert after_dup["processing_attempts"] == attempts_after_first


def test_maintenance_tasks_expired_shares_incomplete_uploads_and_reconciliation(
    jobs_env,
) -> None:
    """Periodic maintenance tasks cleanly mark expired shares, delete stale pending uploads, and reconcile storage."""
    client, session_local, storage = jobs_env
    headers, user_id = _register(client, "maint@example.com", "Maint Runner")

    # 1. Create active file + share then backdate expiry
    active_file = _upload_file(
        client,
        storage,
        headers,
        filename="valid.pdf",
        content_type="application/pdf",
        payload=VALID_PDF_BYTES,
    )
    share_resp = client.post(
        "/api/v1/shares",
        json={"file_id": active_file["id"], "expires_in_minutes": 60},
        headers=headers,
    )
    assert share_resp.status_code == 201
    share_id = uuid.UUID(share_resp.json()["share"]["id"])

    # 2. Create stale pending upload directly backdated past expiry
    stale_init = client.post(
        "/api/v1/files/upload-url",
        json={
            "filename": "abandoned.pdf",
            "content_type": "application/pdf",
            "size_bytes": len(VALID_PDF_BYTES),
        },
        headers=headers,
    ).json()
    storage.simulate_client_put(
        upload_url=stale_init["upload_url"],
        content_type="application/pdf",
        body=VALID_PDF_BYTES,
    )

    with session_local() as db:
        s_row = db.scalar(select(Share).where(Share.id == share_id))
        assert s_row is not None
        s_row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)

        p_row = db.scalar(
            select(FileRecord).where(FileRecord.id == uuid.UUID(stale_init["file_id"]))
        )
        assert p_row is not None
        p_row.upload_expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
        db.commit()

        exp_res1 = cleanup_expired_shares_batch(db)
        assert exp_res1["expired_marked"] == 1
        exp_res2 = cleanup_expired_shares_batch(db)
        assert exp_res2["expired_marked"] == 0

        inc_res1 = cleanup_all_incomplete_uploads(db, storage)
        assert inc_res1["cleaned_pending"] == 1
        assert stale_init["object_key"] not in storage.objects
        inc_res2 = cleanup_all_incomplete_uploads(db, storage)
        assert inc_res2["cleaned_pending"] == 0

        rec_res = reconcile_all_users_storage(
            db, storage, target_user_id=uuid.UUID(user_id)
        )
        assert rec_res["total_used_bytes"] == len(VALID_PDF_BYTES)

    maint_ep = client.post("/api/v1/jobs/maintenance/run", headers=headers)
    assert maint_ep.status_code == 200
    assert maint_ep.json()["reconciled_used_bytes"] == len(VALID_PDF_BYTES)
