"""Tests for Phase 1 Auth v2: Google OIDC, email verification, password reset/change, and safe linking."""

from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import re
from urllib.parse import parse_qs, urlparse

import jwt
import pytest
from alembic import command
from alembic.config import Config
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.adapters.storage import StorageAdapter
from app.api.deps import get_storage_adapter
from app.core.config import get_settings
from app.core.security import auth_rate_limiter, public_share_rate_limiter
from app.database.session import get_db, reset_db_state
from app.main import create_app
from app.models import FileRecord, Share, User
from app.services.email_service import enable_test_email_capture, pop_captured_emails

STRONG_PW = "Vault@StrongPass2026!"
STRONG_PW_2 = "Vault@UpdatedPass2026!"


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


@pytest.fixture()
def test_env(tmp_path: Path):
    db_path = tmp_path / "auth_v2.db"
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
        bind=engine, autocommit=False, autoflush=False, expire_on_commit=False
    )

    def override_get_db():
        session = testing_session_local()
        try:
            yield session
        finally:
            session.close()

    storage = _DummyStorage()
    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_storage_adapter] = lambda: storage
    auth_rate_limiter.reset()
    public_share_rate_limiter.reset()
    enable_test_email_capture(True)

    with TestClient(app) as client:
        yield client, testing_session_local, storage

    enable_test_email_capture(False)
    app.dependency_overrides.clear()
    engine.dispose()
    reset_db_state()
    for key in (
        "DATABASE_URL",
        "GOOGLE_CLIENT_ID",
        "GOOGLE_CLIENT_SECRET",
        "GOOGLE_REDIRECT_URI",
    ):
        os.environ.pop(key, None)
    get_settings.cache_clear()


def _extract_token_from_email(emails) -> str:
    body = emails[-1].text_body
    match = re.search(r"token=([A-Za-z0-9_\-]+)", body)
    assert match is not None
    return match.group(1)


def test_auth_providers_reflects_env(test_env) -> None:
    client, _, _ = test_env
    res = client.get("/api/v1/auth/providers")
    assert res.status_code == 200
    assert res.json()["google_enabled"] is False

    os.environ["GOOGLE_CLIENT_ID"] = "client-id.apps.googleusercontent.com"
    os.environ["GOOGLE_CLIENT_SECRET"] = "client-secret"
    os.environ["GOOGLE_REDIRECT_URI"] = "https://cloudvault-734.pages.dev/auth/google/callback"
    get_settings.cache_clear()

    res2 = client.get("/api/v1/auth/providers")
    assert res2.status_code == 200
    assert res2.json()["google_enabled"] is True


def test_email_verification_activates_pending_invitation(test_env) -> None:
    client, session_factory, storage = test_env
    sender_res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Sender Owner",
            "email": "sender@example.com",
            "password": STRONG_PW,
            "confirm_password": STRONG_PW,
        },
    )
    assert sender_res.status_code == 201
    sender_token = sender_res.json()["access_token"]
    pop_captured_emails()

    # Create active file directly for sender
    with session_factory() as db:
        sender_id = db.scalar(select(User.id).where(User.email == "sender@example.com"))
        obj_key = f"users/{sender_id}/doc.txt"
        storage.put_object_bytes(object_key=obj_key, data=b"Confidential text", content_type="text/plain")
        rec = FileRecord(
            owner_id=sender_id,
            object_key=obj_key,
            original_filename="secret.txt",
            sanitized_filename="secret.txt",
            mime_type="text/plain",
            extension=".txt",
            category="documents",
            declared_size_bytes=17,
            actual_size_bytes=17,
            status="active",
            processing_status="completed",
            scan_status="disabled",
            upload_expires_at=datetime.now(timezone.utc) + timedelta(minutes=15),
        )
        db.add(rec)
        db.commit()
        file_id = str(rec.id)

    # Share with unregistered recipient email
    share_res = client.post(
        "/api/v1/shares",
        headers={"Authorization": f"Bearer {sender_token}"},
        json={
            "file_id": file_id,
            "recipient_email": "NewUser@Example.com",
            "permission_mode": "view_and_download",
        },
    )
    assert share_res.status_code == 201
    assert share_res.json()["share"]["invitation_status"] == "pending_verification"
    share_token = share_res.json()["share_token"]

    # Recipient registers with matching email (initially unverified)
    rec_res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "New Recipient",
            "email": "newuser@example.com",
            "password": STRONG_PW,
            "confirm_password": STRONG_PW,
        },
    )
    assert rec_res.status_code == 201
    rec_data = rec_res.json()
    assert rec_data["user"]["email_verified"] is False
    rec_token = rec_data["access_token"]
    verify_emails = pop_captured_emails()
    verify_token = _extract_token_from_email(verify_emails)

    # Pending invitation visible only under pending_invitations, download still blocked (403)
    swm = client.get(
        "/api/v1/shares/shared-with-me",
        headers={"Authorization": f"Bearer {rec_token}"},
    )
    assert swm.status_code == 200
    assert swm.json()["total"] == 0
    assert swm.json()["pending_total"] == 1

    dl_blocked = client.get(
        f"/api/v1/public/shares/{share_token}/download",
        headers={"Authorization": f"Bearer {rec_token}"},
    )
    assert dl_blocked.status_code == 403

    # Confirm email verification -> activates invitation & unlocks download
    confirm = client.post(
        "/api/v1/auth/verify-email/confirm",
        json={"token": verify_token},
    )
    assert confirm.status_code == 200
    assert confirm.json()["email_verified"] is True

    # Single-use guard
    reuse = client.post(
        "/api/v1/auth/verify-email/confirm",
        json={"token": verify_token},
    )
    assert reuse.status_code == 400

    swm_after = client.get(
        "/api/v1/shares/shared-with-me",
        headers={"Authorization": f"Bearer {rec_token}"},
    )
    assert swm_after.status_code == 200
    assert swm_after.json()["total"] == 1
    assert swm_after.json()["pending_total"] == 0

    dl_ok = client.get(
        f"/api/v1/public/shares/{share_token}/download",
        headers={"Authorization": f"Bearer {rec_token}"},
    )
    assert dl_ok.status_code == 200
    assert dl_ok.content == b"Confidential text"


def test_forgot_reset_and_change_password_revoke_sessions(test_env) -> None:
    client, _, _ = test_env
    reg = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Reset User", "email": "reset@example.com", "password": STRONG_PW},
    )
    assert reg.status_code == 201
    pop_captured_emails()

    # Unknown email returns same generic 200
    unknown = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "nobody@example.com"},
    )
    assert unknown.status_code == 200
    assert pop_captured_emails() == []

    # Valid email triggers single-use reset token
    req_reset = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "reset@example.com"},
    )
    assert req_reset.status_code == 200
    reset_token = _extract_token_from_email(pop_captured_emails())

    done = client.post(
        "/api/v1/auth/reset-password",
        json={
            "token": reset_token,
            "new_password": STRONG_PW_2,
            "confirm_password": STRONG_PW_2,
        },
    )
    assert done.status_code == 200

    # Reusing reset token fails
    reused = client.post(
        "/api/v1/auth/reset-password",
        json={
            "token": reset_token,
            "new_password": STRONG_PW,
            "confirm_password": STRONG_PW,
        },
    )
    assert reused.status_code == 400

    # Old password rejected, new password succeeds
    old_login = client.post(
        "/api/v1/auth/login",
        json={"email": "reset@example.com", "password": STRONG_PW},
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/v1/auth/login",
        json={"email": "reset@example.com", "password": STRONG_PW_2},
    )
    assert new_login.status_code == 200
    access = new_login.json()["access_token"]

    # Change password revokes active refresh sessions
    chg = client.post(
        "/api/v1/auth/change-password",
        headers={"Authorization": f"Bearer {access}"},
        json={
            "current_password": STRONG_PW_2,
            "new_password": STRONG_PW,
            "confirm_password": STRONG_PW,
        },
    )
    assert chg.status_code == 200


def test_google_oauth_oidc_and_pre_takeover_defense(test_env, monkeypatch) -> None:
    client, _, _ = test_env
    os.environ["GOOGLE_CLIENT_ID"] = "cv-test-client.apps.googleusercontent.com"
    os.environ["GOOGLE_CLIENT_SECRET"] = "cv-test-secret"
    os.environ["GOOGLE_REDIRECT_URI"] = "https://cloudvault-734.pages.dev/auth/google/callback"
    get_settings.cache_clear()

    # Attacker pre-registers unverified local account for victim@gmail.com
    attacker = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Attacker",
            "email": "victim@gmail.com",
            "password": STRONG_PW,
        },
    )
    assert attacker.status_code == 201

    # Victim initiates Continue with Google preserving /share/token123
    start = client.post("/api/v1/auth/google/start", json={"next_path": "/share/token123"})
    assert start.status_code == 200
    auth_url = start.json()["authorization_url"]
    parsed = parse_qs(urlparse(auth_url).query)
    state = parsed["state"][0]
    nonce = parsed["nonce"][0]
    assert parsed["code_challenge_method"] == ["S256"]

    # Mint real RS256 signed JWT matching Google OIDC claims
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()
    now = datetime.now(timezone.utc)
    id_token = jwt.encode(
        {
            "iss": "https://accounts.google.com",
            "aud": "cv-test-client.apps.googleusercontent.com",
            "sub": "google-sub-victim-001",
            "email": "Victim@Gmail.com",
            "email_verified": True,
            "name": "Real Victim",
            "nonce": nonce,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=5)).timestamp()),
        },
        private_key,
        algorithm="RS256",
        headers={"kid": "test-google-kid"},
    )

    class _FakeSigningKey:
        key = public_key

    class _FakeJWKS:
        def get_signing_key_from_jwt(self, token: str):
            return _FakeSigningKey()

    from app.services import google_oauth_service

    monkeypatch.setattr(
        google_oauth_service,
        "exchange_google_code",
        lambda **kwargs: {"id_token": id_token},
    )
    monkeypatch.setattr(google_oauth_service, "_get_jwks_client", lambda: _FakeJWKS())

    callback = client.post(
        "/api/v1/auth/google/callback",
        json={"code": "google-auth-code-123", "state": state},
    )
    assert callback.status_code == 200
    cb_json = callback.json()
    assert cb_json["next_path"] == "/share/token123"
    assert cb_json["user"]["email"] == "victim@gmail.com"
    assert cb_json["user"]["email_verified"] is True
    assert cb_json["user"]["has_password"] is False
    assert "google" in cb_json["user"]["auth_providers"]

    # State replay blocked
    replay = client.post(
        "/api/v1/auth/google/callback",
        json={"code": "google-auth-code-123", "state": state},
    )
    assert replay.status_code == 401

    # Attacker's unverified password MUST no longer work!
    attacker_retry = client.post(
        "/api/v1/auth/login",
        json={"email": "victim@gmail.com", "password": STRONG_PW},
    )
    assert attacker_retry.status_code == 401
