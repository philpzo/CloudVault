"""Module 3 tests for MinIO storage adapter, presigned uploads, validation, and quotas."""

import hashlib
import os
import urllib.parse
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.adapters.storage import (
    MinIOStorageAdapter,
    PresignedUploadTarget,
    StorageAdapter,
    StoredObjectMetadata,
)
from app.api.deps import get_storage_adapter
from app.core.config import Settings, get_settings
from app.core.security import auth_rate_limiter
from app.database.session import get_db, reset_db_state
from app.main import create_app
from app.models import ActivityLog, FileRecord, StorageQuota, User
from app.services.file_service import cleanup_expired_pending_uploads

VALID_PASSWORD = "Vault@StrongPassword2026!"
VALID_PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
VALID_PDF_BYTES = b"%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"


class LocalS3ContractAdapter(StorageAdapter):
    """In-memory S3-compatible storage double implementing the exact StorageAdapter contract."""

    def __init__(self, bucket_name: str = "cloudvault-private") -> None:
        self.bucket_name = bucket_name
        self.bucket_initialized = True
        self.anonymous_access = "none"
        self.objects: dict[str, tuple[bytes, str, str]] = {}
        self.signed_tokens: dict[str, tuple[str, str]] = {}

    def ensure_bucket_exists(self) -> None:
        self.bucket_initialized = True

    def object_exists(self, object_key: str) -> bool:
        return object_key in self.objects

    def get_object_metadata(self, object_key: str) -> StoredObjectMetadata | None:
        entry = self.objects.get(object_key)
        if entry is None:
            return None
        payload, content_type, etag = entry
        return StoredObjectMetadata(
            object_key=object_key,
            size_bytes=len(payload),
            content_type=content_type,
            etag=etag,
            last_modified=datetime.now(timezone.utc),
        )

    def read_object_prefix(self, object_key: str, num_bytes: int = 32) -> bytes:
        entry = self.objects.get(object_key)
        if entry is None:
            raise RuntimeError("Object not found")
        return entry[0][:num_bytes]

    def iter_object_chunks(self, object_key: str, chunk_size: int = 65536):
        entry = self.objects.get(object_key)
        if entry is None:
            raise RuntimeError("Object not found")
        data = entry[0]
        for idx in range(0, len(data), chunk_size):
            yield data[idx : idx + chunk_size]

    def delete_object(self, object_key: str) -> None:
        self.objects.pop(object_key, None)

    def put_object(
        self,
        object_key: str,
        data: bytes,
        *,
        content_type: str,
    ) -> StoredObjectMetadata:
        etag = hashlib.md5(data).hexdigest()
        self.objects[object_key] = (data, content_type, etag)
        return StoredObjectMetadata(
            object_key=object_key,
            size_bytes=len(data),
            content_type=content_type,
            etag=etag,
            last_modified=datetime.now(timezone.utc),
        )

    def generate_presigned_upload_url(
        self,
        object_key: str,
        *,
        content_type: str,
        expires_in_seconds: int = 300,
    ) -> PresignedUploadTarget:
        token = uuid.uuid4().hex
        self.signed_tokens[object_key] = (token, content_type)
        encoded_key = urllib.parse.quote(object_key, safe="/")
        url = (
            f"http://localhost:9000/{self.bucket_name}/{encoded_key}"
            f"?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires={expires_in_seconds}&X-Test-Sig={token}"
        )
        return PresignedUploadTarget(
            upload_url=url,
            method="PUT",
            required_headers={"Content-Type": content_type},
            expires_in_seconds=expires_in_seconds,
        )

    def generate_presigned_download_url(
        self,
        object_key: str,
        *,
        filename: str,
        expires_in_seconds: int = 300,
    ) -> str:
        encoded_key = urllib.parse.quote(object_key, safe="/")
        return (
            f"http://localhost:9000/{self.bucket_name}/{encoded_key}"
            f"?X-Amz-Expires={expires_in_seconds}"
        )

    def simulate_client_put(
        self,
        *,
        upload_url: str,
        content_type: str,
        body: bytes,
    ) -> int:
        """Simulate browser HTTP PUT to presigned MinIO URL."""
        parsed = urllib.parse.urlparse(upload_url)
        prefix = f"/{self.bucket_name}/"
        object_key = urllib.parse.unquote(parsed.path.removeprefix(prefix))
        query = urllib.parse.parse_qs(parsed.query)
        sig = (query.get("X-Test-Sig") or [None])[0]
        expected = self.signed_tokens.get(object_key)
        if not expected or expected[0] != sig or expected[1] != content_type:
            return 403
        etag = hashlib.md5(body).hexdigest()
        self.objects[object_key] = (body, content_type, etag)
        return 200

    def simulate_anonymous_public_get(self, object_key: str) -> int:
        """Private bucket must reject unsigned anonymous access."""
        if self.anonymous_access == "none":
            return 403
        return 200 if object_key in self.objects else 404


@pytest.fixture()
def upload_env(tmp_path: Path):
    """Set up migrated DB, app, and local storage adapter."""
    db_path = tmp_path / "cloudvault_upload_test.db"
    db_url = f"sqlite:///{db_path.as_posix()}"

    os.environ["DATABASE_URL"] = db_url
    os.environ["MAX_UPLOAD_SIZE_BYTES"] = "1024"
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
        yield client, testing_session_local, storage

    app.dependency_overrides.clear()
    engine.dispose()
    reset_db_state()
    os.environ.pop("DATABASE_URL", None)
    os.environ.pop("MAX_UPLOAD_SIZE_BYTES", None)
    get_settings.cache_clear()


def _register_and_headers(
    client: TestClient, *, email: str, full_name: str = "Test User"
) -> tuple[dict[str, str], str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"full_name": full_name, "email": email, "password": VALID_PASSWORD},
    )
    assert resp.status_code == 201
    data = resp.json()
    return {"Authorization": f"Bearer {data['access_token']}"}, data["user"]["id"]


def test_minio_adapter_presigned_urls_use_app_credentials_and_s3v4() -> None:
    settings = Settings(
        MINIO_ENDPOINT="localhost:9000",
        MINIO_PUBLIC_ENDPOINT="localhost:9000",
        MINIO_APP_ACCESS_KEY="cloudvault_app_service",
        MINIO_APP_SECRET_KEY="app_secret_key_for_signing_test",
        MINIO_BUCKET_NAME="cloudvault-private",
        MINIO_USE_SSL=False,
    )
    adapter = MinIOStorageAdapter(settings)
    target = adapter.generate_presigned_upload_url(
        "users/u1/f1/spec.pdf",
        content_type="application/pdf",
        expires_in_seconds=300,
    )
    assert target.method == "PUT"
    assert target.required_headers == {"Content-Type": "application/pdf"}
    assert "http://localhost:9000/cloudvault-private/users/u1/f1/spec.pdf" in target.upload_url
    assert "X-Amz-Algorithm=AWS4-HMAC-SHA256" in target.upload_url
    assert "X-Amz-Credential=cloudvault_app_service" in target.upload_url
    assert "X-Amz-Expires=300" in target.upload_url

    dl_url = adapter.generate_presigned_download_url(
        "users/u1/f1/spec.pdf",
        filename="spec.pdf",
        expires_in_seconds=120,
    )
    assert "X-Amz-Expires=120" in dl_url
    assert "response-content-disposition" in dl_url.lower()


def test_successful_presigned_upload_stores_object_metadata_quota_and_activity(upload_env) -> None:
    client, session_factory, storage = upload_env
    headers, user_id = _register_and_headers(client, email="uploader@example.com")

    init_resp = client.post(
        "/api/v1/files/upload-url",
        headers=headers,
        json={
            "filename": "architecture-diagram.png",
            "content_type": "image/png",
            "size_bytes": len(VALID_PNG_BYTES),
        },
    )
    assert init_resp.status_code == 200
    init_data = init_resp.json()
    assert init_data["object_key"].startswith(f"users/{user_id}/{init_data['file_id']}/")

    put_status = storage.simulate_client_put(
        upload_url=init_data["upload_url"],
        content_type="image/png",
        body=VALID_PNG_BYTES,
    )
    assert put_status == 200
    assert storage.object_exists(init_data["object_key"])
    assert storage.simulate_anonymous_public_get(init_data["object_key"]) == 403

    complete_resp = client.post(
        "/api/v1/files/complete",
        headers=headers,
        json={"file_id": init_data["file_id"]},
    )
    assert complete_resp.status_code == 200
    completed = complete_resp.json()
    assert completed["status"] == "active"
    assert completed["size_bytes"] == len(VALID_PNG_BYTES)
    assert completed["category"] == "images"

    list_resp = client.get("/api/v1/files", headers=headers)
    assert list_resp.status_code == 200
    assert list_resp.json()["total"] == 1

    act_resp = client.get("/api/v1/files/activities", headers=headers)
    assert act_resp.status_code == 200
    assert any(item["action"] == "file_uploaded" for item in act_resp.json()["items"])

    with session_factory() as db:
        quota = db.scalar(
            select(StorageQuota).where(StorageQuota.user_id == uuid.UUID(user_id))
        )
        assert quota is not None
        assert quota.used_storage_bytes == len(VALID_PNG_BYTES)


@pytest.mark.parametrize(
    ("filename", "content_type"),
    [
        ("payload.exe", "application/octet-stream"),
        ("xss.html", "text/html"),
        ("vector.svg", "image/svg+xml"),
        ("../escape.pdf", "application/pdf"),
        ("mismatch.pdf", "image/png"),
    ],
)
def test_invalid_file_types_and_paths_are_rejected(
    upload_env, filename: str, content_type: str
) -> None:
    client, _, _ = upload_env
    headers, _ = _register_and_headers(client, email="badtype@example.com")

    resp = client.post(
        "/api/v1/files/upload-url",
        headers=headers,
        json={"filename": filename, "content_type": content_type, "size_bytes": 128},
    )
    assert resp.status_code == 422


def test_spoofed_file_signature_rejected_and_deleted_from_storage(upload_env) -> None:
    client, session_factory, storage = upload_env
    headers, _ = _register_and_headers(client, email="spoof@example.com")

    spoofed_bytes = b"<html><script>alert('xss')</script></html>"
    init_data = client.post(
        "/api/v1/files/upload-url",
        headers=headers,
        json={
            "filename": "fake.png",
            "content_type": "image/png",
            "size_bytes": len(spoofed_bytes),
        },
    ).json()

    assert (
        storage.simulate_client_put(
            upload_url=init_data["upload_url"],
            content_type="image/png",
            body=spoofed_bytes,
        )
        == 200
    )

    complete_resp = client.post(
        "/api/v1/files/complete",
        headers=headers,
        json={"file_id": init_data["file_id"]},
    )
    assert complete_resp.status_code == 400
    assert not storage.object_exists(init_data["object_key"])

    with session_factory() as db:
        rec = db.scalar(
            select(FileRecord).where(FileRecord.id == uuid.UUID(init_data["file_id"]))
        )
        assert rec is not None
        assert rec.status == "failed"

        sec_log = db.scalar(
            select(ActivityLog).where(ActivityLog.file_id == rec.id)
        )
        assert sec_log is not None
        assert sec_log.category == "security"


def test_oversized_file_rejected_at_init_and_on_tampered_put(upload_env) -> None:
    client, _, storage = upload_env
    headers, _ = _register_and_headers(client, email="oversized@example.com")

    # Exceeds MAX_UPLOAD_SIZE_BYTES=1024 configured in fixture
    init_oversized = client.post(
        "/api/v1/files/upload-url",
        headers=headers,
        json={
            "filename": "huge.pdf",
            "content_type": "application/pdf",
            "size_bytes": 4096,
        },
    )
    assert init_oversized.status_code == 413

    # Bypass declaration with small size, then PUT oversized payload directly to storage
    init_small = client.post(
        "/api/v1/files/upload-url",
        headers=headers,
        json={
            "filename": "sneaky.pdf",
            "content_type": "application/pdf",
            "size_bytes": len(VALID_PDF_BYTES),
        },
    ).json()

    tampered_body = VALID_PDF_BYTES + (b"A" * 2000)
    assert (
        storage.simulate_client_put(
            upload_url=init_small["upload_url"],
            content_type="application/pdf",
            body=tampered_body,
        )
        == 200
    )

    complete_resp = client.post(
        "/api/v1/files/complete",
        headers=headers,
        json={"file_id": init_small["file_id"]},
    )
    assert complete_resp.status_code == 413
    assert not storage.object_exists(init_small["object_key"])


def test_unauthorized_and_cross_user_upload_isolation(upload_env) -> None:
    client, _, storage = upload_env

    # Unauthenticated request rejected
    unauth = client.post(
        "/api/v1/files/upload-url",
        json={"filename": "doc.pdf", "content_type": "application/pdf", "size_bytes": 64},
    )
    assert unauth.status_code == 401

    headers_a, _ = _register_and_headers(client, email="owner-a@example.com", full_name="Owner A")
    headers_b, _ = _register_and_headers(client, email="attacker-b@example.com", full_name="User B")

    init_a = client.post(
        "/api/v1/files/upload-url",
        headers=headers_a,
        json={
            "filename": "private.pdf",
            "content_type": "application/pdf",
            "size_bytes": len(VALID_PDF_BYTES),
        },
    ).json()

    storage.simulate_client_put(
        upload_url=init_a["upload_url"],
        content_type="application/pdf",
        body=VALID_PDF_BYTES,
    )

    # User B cannot complete or abort User A's file
    cross_complete = client.post(
        "/api/v1/files/complete",
        headers=headers_b,
        json={"file_id": init_a["file_id"]},
    )
    assert cross_complete.status_code == 404

    cross_abort = client.post(
        f"/api/v1/files/{init_a['file_id']}/abort",
        headers=headers_b,
    )
    assert cross_abort.status_code == 404

    # Owner A completes cleanly; User B still sees zero files
    ok_complete = client.post(
        "/api/v1/files/complete",
        headers=headers_a,
        json={"file_id": init_a["file_id"]},
    )
    assert ok_complete.status_code == 200
    assert client.get("/api/v1/files", headers=headers_b).json()["total"] == 0


def test_failed_and_aborted_uploads_do_not_create_active_records(upload_env) -> None:
    client, session_factory, storage = upload_env
    headers, user_id = _register_and_headers(client, email="abort@example.com")

    # Case 1: Complete called without uploading object
    missing_init = client.post(
        "/api/v1/files/upload-url",
        headers=headers,
        json={"filename": "missing.pdf", "content_type": "application/pdf", "size_bytes": 50},
    ).json()
    missing_complete = client.post(
        "/api/v1/files/complete",
        headers=headers,
        json={"file_id": missing_init["file_id"]},
    )
    assert missing_complete.status_code == 400

    # Case 2: Aborted upload cleans up partial object in storage
    abort_init = client.post(
        "/api/v1/files/upload-url",
        headers=headers,
        json={
            "filename": "cancelled.png",
            "content_type": "image/png",
            "size_bytes": len(VALID_PNG_BYTES),
        },
    ).json()
    storage.simulate_client_put(
        upload_url=abort_init["upload_url"],
        content_type="image/png",
        body=VALID_PNG_BYTES,
    )
    abort_resp = client.post(f"/api/v1/files/{abort_init['file_id']}/abort", headers=headers)
    assert abort_resp.status_code == 200
    assert abort_resp.json()["status"] == "failed"
    assert not storage.object_exists(abort_init["object_key"])

    # Case 3: Expired pending upload cleanup
    expired_init = client.post(
        "/api/v1/files/upload-url",
        headers=headers,
        json={
            "filename": "stale.pdf",
            "content_type": "application/pdf",
            "size_bytes": len(VALID_PDF_BYTES),
        },
    ).json()
    storage.simulate_client_put(
        upload_url=expired_init["upload_url"],
        content_type="application/pdf",
        body=VALID_PDF_BYTES,
    )

    with session_factory() as db:
        stale = db.scalar(
            select(FileRecord).where(FileRecord.id == uuid.UUID(expired_init["file_id"]))
        )
        assert stale is not None
        stale.upload_expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()

        cleaned = cleanup_expired_pending_uploads(db=db, storage=storage)
        assert cleaned == 1
        assert not storage.object_exists(expired_init["object_key"])

        quota = db.scalar(
            select(StorageQuota).where(StorageQuota.user_id == uuid.UUID(user_id))
        )
        assert quota is not None
        assert quota.used_storage_bytes == 0

    assert client.get("/api/v1/files", headers=headers).json()["total"] == 0


def test_quota_limits_are_enforced(upload_env) -> None:
    client, session_factory, storage = upload_env
    headers, user_id = _register_and_headers(client, email="quota@example.com")

    with session_factory() as db:
        quota = db.scalar(
            select(StorageQuota).where(StorageQuota.user_id == uuid.UUID(user_id))
        )
        assert quota is not None
        quota.max_storage_bytes = 60
        db.commit()

    # First small PDF (46 bytes) succeeds
    resp1 = client.post(
        "/api/v1/files/upload-url",
        headers=headers,
        json={
            "filename": "small.pdf",
            "content_type": "application/pdf",
            "size_bytes": len(VALID_PDF_BYTES),
        },
    )
    assert resp1.status_code == 200
    d1 = resp1.json()
    storage.simulate_client_put(
        upload_url=d1["upload_url"],
        content_type="application/pdf",
        body=VALID_PDF_BYTES,
    )
    assert (
        client.post(
            "/api/v1/files/complete",
            headers=headers,
            json={"file_id": d1["file_id"]},
        ).status_code
        == 200
    )

    # Second upload exceeds remaining quota (60 - 46 = 14 bytes remaining)
    resp2 = client.post(
        "/api/v1/files/upload-url",
        headers=headers,
        json={
            "filename": "exceeds.png",
            "content_type": "image/png",
            "size_bytes": len(VALID_PNG_BYTES),
        },
    )
    assert resp2.status_code == 413


@pytest.mark.skipif(
    os.getenv("MINIO_LIVE_TEST") != "1",
    reason="Set MINIO_LIVE_TEST=1 with Docker MinIO running to execute live MinIO S3 upload test.",
)
def test_live_minio_bucket_upload_and_private_access() -> None:
    """Live MinIO integration test verifying signed PUT works and anonymous GET returns 403."""
    import httpx

    settings = get_settings()
    adapter = MinIOStorageAdapter(settings)
    adapter.ensure_bucket_exists()

    key = f"integration-test/{uuid.uuid4()}/live-check.txt"
    payload = b"CloudVault live MinIO integration check"
    target = adapter.generate_presigned_upload_url(
        key, content_type="text/plain", expires_in_seconds=120
    )

    put_resp = httpx.put(
        target.upload_url,
        content=payload,
        headers=target.required_headers,
        timeout=10.0,
    )
    assert put_resp.status_code in {200, 204}
    assert adapter.object_exists(key)

    public_url = f"http://{settings.MINIO_ENDPOINT}/{settings.MINIO_BUCKET_NAME}/{key}"
    anon_get = httpx.get(public_url, timeout=10.0)
    assert anon_get.status_code in {401, 403}

    adapter.delete_object(key)
    assert not adapter.object_exists(key)
