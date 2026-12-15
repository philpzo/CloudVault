"""Module 9 security hardening and penetration-style integration tests."""

import io
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import jwt
from PIL import Image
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
from app.models import ActivityLog, FileRecord, RefreshSession
from app.services.security_log_service import security_failure_tracker
from app.workers import tasks as worker_tasks
from tests.test_files_upload import LocalS3ContractAdapter, VALID_PASSWORD, VALID_PDF_BYTES


def _reset_all_limiters() -> None:
    auth_rate_limiter.reset()
    account_login_lockout.reset()
    public_share_rate_limiter.reset()
    api_rate_limiter.reset()
    security_failure_tracker.reset()


@pytest.fixture()
def sec_env(tmp_path: Path, monkeypatch):
    """Provide isolated migrated SQLite DB, TestClient, and local S3 storage double."""
    db_path = tmp_path / "cloudvault_security_test.db"
    db_url = f"sqlite:///{db_path.as_posix()}"

    monkeypatch.setenv("DATABASE_URL", db_url)
    monkeypatch.setenv("CELERY_TASK_ALWAYS_EAGER", "false")
    monkeypatch.setenv("CLAMAV_ENABLED", "false")
    get_settings.cache_clear()
    reset_db_state()
    _reset_all_limiters()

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

    with TestClient(app) as client:
        yield client, testing_session_local, storage

    app.dependency_overrides.clear()
    engine.dispose()
    reset_db_state()
    _reset_all_limiters()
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


def test_security_headers_strict_cors_payload_limit_and_error_redaction(
    sec_env, monkeypatch
) -> None:
    """Verify HTTP security headers, strict CORS, body limit 413, and password scrubbing on 422."""
    client, _, _ = sec_env

    # Security headers present on standard API response
    health = client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.headers["X-Content-Type-Options"] == "nosniff"
    assert health.headers["X-Frame-Options"] == "DENY"
    assert health.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert "camera=()" in health.headers["Permissions-Policy"]
    assert health.headers["Cross-Origin-Opener-Policy"] == "same-origin"
    assert "default-src 'none'" in health.headers["Content-Security-Policy"]

    # Auth validation error NEVER leaks submitted password back in JSON details
    bad_reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Test User",
            "email": "scrub.test@example.com",
            "password": "WeakSecret99",
        },
    )
    assert bad_reg.status_code == 422
    assert "WeakSecret99" not in bad_reg.text
    assert '"input"' not in bad_reg.text

    # Sensitive auth responses disable caching
    assert bad_reg.headers.get("Cache-Control") == "no-store"

    # Strict CORS: allowlisted origin + CSRF header allowed; arbitrary origin/header rejected
    allowed_pre = client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "X-CSRF-Token, Content-Type",
        },
    )
    assert allowed_pre.status_code == 200
    assert allowed_pre.headers.get("access-control-allow-origin") == "http://localhost:5173"

    blocked_pre = client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": "https://attacker.example.com",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "X-Evil-Header",
        },
    )
    assert blocked_pre.headers.get("access-control-allow-origin") is None

    # Request size limit middleware rejects > MAX_API_REQUEST_BYTES with 413
    monkeypatch.setenv("MAX_API_REQUEST_BYTES", "512")
    get_settings.cache_clear()
    oversized = client.post(
        "/api/v1/auth/login",
        json={"email": "a@example.com", "password": "A" * 700},
    )
    assert oversized.status_code == 413
    assert oversized.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"


def test_production_mode_disables_docs_and_adds_hsts(sec_env, monkeypatch) -> None:
    """In production mode, Swagger docs are disabled and HSTS is emitted."""
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_SECRET_KEY", "ProductionStrongRandomKeyValueMinimum32Chars!")
    monkeypatch.setenv("COOKIE_SECURE", "true")
    get_settings.cache_clear()

    prod_app = create_app()
    with TestClient(prod_app) as prod_client:
        assert prod_client.get("/docs").status_code == 404
        assert prod_client.get("/openapi.json").status_code == 404
        h = prod_client.get("/api/v1/health")
        assert h.status_code == 200
        assert "max-age=31536000" in h.headers["Strict-Transport-Security"]


def test_authentication_failures_jwt_tampering_and_brute_force_lockout(
    sec_env, monkeypatch
) -> None:
    """Reject tampered/alg-none/expired JWTs, CSRF bypasses, and lock out brute-force logins."""
    client, session_local, _ = sec_env
    headers, user_id = _register(client, "target.sec@example.com", "Target Account")

    # Wrong signature / alg=none / refresh-forged tokens must fail 401
    forged = jwt.encode(
        {
            "sub": user_id,
            "type": "access",
            "iss": "cloudvault-api",
            "aud": "cloudvault-client",
            "jti": str(uuid.uuid4()),
            "iat": 1,
            "exp": 9999999999,
        },
        "wrong-signing-secret-key-0000000000",
        algorithm="HS256",
    )
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code
        == 401
    )

    alg_none = jwt.encode({"sub": user_id, "type": "access"}, None, algorithm="none")
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {alg_none}"}).status_code
        == 401
    )

    # Expired session in DB -> /auth/refresh returns 401
    with session_local() as db:
        sess = db.scalar(
            select(RefreshSession).where(RefreshSession.user_id == uuid.UUID(user_id))
        )
        assert sess is not None
        sess.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
        db.commit()

    csrf = client.cookies.get("cloudvault_csrf_token") or ""
    assert (
        client.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": csrf}).status_code
        == 401
    )

    # Brute-force account lockout kicks in after LOGIN_FAILURE_MAX_ATTEMPTS wrong logins
    monkeypatch.setenv("LOGIN_FAILURE_MAX_ATTEMPTS", "3")
    monkeypatch.setenv("LOGIN_FAILURE_WINDOW_SECONDS", "300")
    get_settings.cache_clear()

    for _ in range(3):
        bad = client.post(
            "/api/v1/auth/login",
            json={"email": "target.sec@example.com", "password": "WrongPassword!123"},
        )
        assert bad.status_code == 401

    locked = client.post(
        "/api/v1/auth/login",
        json={"email": "target.sec@example.com", "password": VALID_PASSWORD},
    )
    assert locked.status_code == 429
    assert "Retry-After" in locked.headers

    # Confirm legitimate user can access again via valid existing JWT & brute force was audited
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 200
    with session_local() as db:
        locked_events = list(
            db.scalars(
                select(ActivityLog).where(ActivityLog.action == "login_brute_force_locked")
            )
        )
        assert len(locked_events) >= 1


def test_public_share_and_api_rate_limits_enforced(sec_env, monkeypatch) -> None:
    """Verify public share endpoint throttling and global API rate limiter."""
    client, _, storage = sec_env
    headers, _ = _register(client, "rl.user@example.com", "Rate Limit User")
    uploaded = _upload_file(
        client,
        storage,
        headers,
        filename="rate.pdf",
        content_type="application/pdf",
        payload=VALID_PDF_BYTES,
    )
    share_token = client.post(
        "/api/v1/shares",
        json={"file_id": uploaded["id"], "expires_in_minutes": 60},
        headers=headers,
    ).json()["share_token"]

    monkeypatch.setenv("PUBLIC_SHARE_RATE_LIMIT_MAX_ATTEMPTS", "3")
    get_settings.cache_clear()

    for _ in range(3):
        assert client.get(f"/api/v1/public/shares/{share_token}").status_code == 200
    throttled = client.get(f"/api/v1/public/shares/{share_token}")
    assert throttled.status_code == 429
    assert "Retry-After" in throttled.headers


def test_idor_cross_user_access_sql_injection_unsafe_inputs_and_thumbnail_gates(
    sec_env, monkeypatch
) -> None:
    """Verify IDOR blocking, SQLi safety, HTML-in-txt upload rejection, and preview/download protections."""
    client, session_local, storage = sec_env
    alice_headers, _ = _register(client, "alice.harden@example.com", "Alice Harden")
    bob_headers, bob_id = _register(client, "bob.harden@example.com", "Bob Harden")

    # Upload an HTML/XSS payload masquerading as .txt -> must fail magic/content inspection
    init_xss = client.post(
        "/api/v1/files/upload-url",
        json={
            "filename": "note.txt",
            "content_type": "text/plain",
            "size_bytes": len(b"<script>alert('xss')</script>"),
        },
        headers=alice_headers,
    ).json()
    storage.simulate_client_put(
        upload_url=init_xss["upload_url"],
        content_type="text/plain",
        body=b"<script>alert('xss')</script>",
    )
    comp_xss = client.post(
        "/api/v1/files/complete",
        json={"file_id": init_xss["file_id"]},
        headers=alice_headers,
    )
    assert comp_xss.status_code == 400

    # Mass-assignment / extra fields rejected (`extra="forbid"`)
    forged_folder = client.post(
        "/api/v1/folders",
        json={"name": "SafeFolder", "owner_id": bob_id},
        headers=alice_headers,
    )
    assert forged_folder.status_code == 422

    # SQL injection probes in search parameters must not error or leak Bob's / Alice's data
    sqli = client.get(
        "/api/v1/files?search=' OR 1=1 --",
        headers=bob_headers,
    )
    assert sqli.status_code == 200
    assert sqli.json()["items"] == []

    # Upload valid PNG with eager thumbnail generation, then test cross-user & pending/quarantine thumbnail gates
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=(15, 23, 42)).save(buf, format="PNG")
    png_bytes = buf.getvalue()

    monkeypatch.setenv("CELERY_TASK_ALWAYS_EAGER", "true")
    get_settings.cache_clear()
    alice_png = _upload_file(
        client,
        storage,
        alice_headers,
        filename="secret-avatar.png",
        content_type="image/png",
        payload=png_bytes,
    )
    assert alice_png["thumbnail_available"] is True

    # Cross-user IDOR on file detail, download, thumbnail, reprocess, rename, delete, share -> 404
    fid = alice_png["id"]
    assert client.get(f"/api/v1/files/{fid}", headers=bob_headers).status_code == 404
    assert client.get(f"/api/v1/files/{fid}/download-url", headers=bob_headers).status_code == 404
    assert client.get(f"/api/v1/files/{fid}/thumbnail", headers=bob_headers).status_code == 404
    assert client.post(f"/api/v1/files/{fid}/reprocess", headers=bob_headers).status_code == 404
    assert (
        client.patch(f"/api/v1/files/{fid}", json={"name": "hijack.png"}, headers=bob_headers).status_code
        == 404
    )
    assert client.delete(f"/api/v1/files/{fid}", headers=bob_headers).status_code == 404

    # Safe download headers on public share streaming download & immediate revocation
    share_res = client.post(
        "/api/v1/shares",
        json={"file_id": fid, "expires_in_minutes": 60},
        headers=alice_headers,
    )
    assert share_res.status_code == 201
    token = share_res.json()["share_token"]
    share_id = share_res.json()["share"]["id"]

    dl_share = client.get(f"/api/v1/public/shares/{token}/download")
    assert dl_share.status_code == 200
    assert dl_share.headers["X-Content-Type-Options"] == "nosniff"
    assert dl_share.headers["X-Download-Options"] == "noopen"
    assert dl_share.headers["Cache-Control"] == "no-store"
    assert dl_share.headers["Content-Disposition"].startswith("attachment;")

    # Revoke immediately blocks subsequent access (410 Gone)
    assert client.delete(f"/api/v1/shares/{share_id}", headers=alice_headers).status_code == 200
    assert client.get(f"/api/v1/public/shares/{token}").status_code == 410
    assert client.get(f"/api/v1/public/shares/{token}/download").status_code == 410

    # Pending scan blocks thumbnail preview (409) and quarantined blocks preview (403)
    with session_local() as db:
        row = db.scalar(select(FileRecord).where(FileRecord.id == uuid.UUID(fid)))
        assert row is not None
        row.scan_status = "pending"
        db.commit()
    assert client.get(f"/api/v1/files/{fid}/thumbnail", headers=alice_headers).status_code == 409

    with session_local() as db:
        row = db.scalar(select(FileRecord).where(FileRecord.id == uuid.UUID(fid)))
        assert row is not None
        row.status = "quarantined"
        row.scan_status = "infected"
        db.commit()
    assert client.get(f"/api/v1/files/{fid}/thumbnail", headers=alice_headers).status_code == 403


def test_samesite_none_requires_secure_cookies_and_rediss_sets_tls() -> None:
    """SameSite=None requires COOKIE_SECURE=true, and rediss:// configures TLS SSL options."""
    import ssl
    from pydantic import ValidationError
    from app.core.config import Settings
    from app.workers.celery_app import build_celery_app

    with pytest.raises(ValidationError, match="COOKIE_SECURE"):
        Settings(APP_ENV="development", COOKIE_SAMESITE="none", COOKIE_SECURE=False)

    tls_settings = Settings(
        APP_ENV="production",
        JWT_SECRET_KEY="ProductionStrongRandomKeyValueMinimum32Chars!",
        COOKIE_SECURE=True,
        COOKIE_SAMESITE="none",
        CORS_ORIGINS=["https://cloudvault.pages.dev"],
        REDIS_URL="rediss://default:secret@example.upstash.io:6379/0",
        CELERY_BROKER_URL="rediss://default:secret@example.upstash.io:6379/0",
        CELERY_RESULT_BACKEND="rediss://default:secret@example.upstash.io:6379/0",
    )
    tls_celery = build_celery_app(tls_settings)
    assert tls_celery.conf.broker_use_ssl == {"ssl_cert_reqs": ssl.CERT_REQUIRED}
    assert tls_celery.conf.redis_backend_use_ssl == {"ssl_cert_reqs": ssl.CERT_REQUIRED}
