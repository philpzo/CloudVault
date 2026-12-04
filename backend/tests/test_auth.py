"""Comprehensive authentication, session rotation, DB, and Alembic tests for Module 2."""

import os
from datetime import timedelta
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.security import auth_rate_limiter, create_access_token, hash_refresh_token
from app.database.session import Base, get_db, reset_db_state
from app.main import create_app
from app.models import RefreshSession, StorageQuota, User

VALID_PASSWORD = "Vault@StrongPassword2026!"


@pytest.fixture()
def test_db(tmp_path: Path):
    """Create an isolated temporary SQLite database with Alembic migrations applied."""
    db_path = tmp_path / "cloudvault_test.db"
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

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    auth_rate_limiter.reset()

    with TestClient(app) as client:
        yield client, testing_session_local, engine

    app.dependency_overrides.clear()
    engine.dispose()
    reset_db_state()
    os.environ.pop("DATABASE_URL", None)
    get_settings.cache_clear()


def _register_helper(
    client: TestClient,
    *,
    full_name: str = "Sujan S",
    email: str = "sujan@example.com",
    password: str = VALID_PASSWORD,
):
    return client.post(
        "/api/v1/auth/register",
        json={"full_name": full_name, "email": email, "password": password},
    )


def test_alembic_migration_created_expected_tables_and_indexes(test_db) -> None:
    _, _, engine = test_db
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    assert {"users", "refresh_sessions", "storage_quotas", "alembic_version"}.issubset(tables)

    user_indexes = {idx["name"] for idx in inspector.get_indexes("users")}
    assert "ix_users_email" in user_indexes


def test_database_health_endpoint_reports_connected(test_db) -> None:
    client, _, _ = test_db
    response = client.get("/api/v1/health/db")

    assert response.status_code == 200
    assert response.json() == {"status": "healthy", "database": "connected"}


def test_successful_registration_creates_argon2_user_quota_and_cookies(test_db) -> None:
    client, session_factory, _ = test_db
    response = _register_helper(client, email="  Sujan.User@Example.Com ")

    assert response.status_code == 201
    data = response.json()
    assert data["token_type"] == "bearer"
    assert data["access_token"]
    assert data["user"]["email"] == "sujan.user@example.com"
    assert data["user"]["full_name"] == "Sujan S"
    assert data["user"]["account_status"] == "active"
    assert data["user"]["storage_quota"]["used_storage_bytes"] == 0
    assert data["user"]["storage_quota"]["max_storage_bytes"] > 0

    settings = get_settings()
    raw_refresh = response.cookies.get(settings.REFRESH_COOKIE_NAME)
    csrf_cookie = response.cookies.get(settings.CSRF_COOKIE_NAME)
    assert raw_refresh
    assert csrf_cookie

    set_cookie_headers = response.headers.get_list("set-cookie")
    refresh_header = next(h for h in set_cookie_headers if settings.REFRESH_COOKIE_NAME in h)
    assert "HttpOnly" in refresh_header

    with session_factory() as db:
        user = db.scalar(select(User).where(User.email == "sujan.user@example.com"))
        assert user is not None
        assert user.password_hash != VALID_PASSWORD
        assert user.password_hash.startswith("$argon2id$")

        quota = db.scalar(select(StorageQuota).where(StorageQuota.user_id == user.id))
        assert quota is not None

        session_row = db.scalar(
            select(RefreshSession).where(RefreshSession.user_id == user.id)
        )
        assert session_row is not None
        assert session_row.token_hash != raw_refresh
        assert session_row.token_hash == hash_refresh_token(raw_refresh)


def test_duplicate_email_registration_is_rejected(test_db) -> None:
    client, _, _ = test_db
    first = _register_helper(client, email="duplicate@example.com")
    assert first.status_code == 201

    second = _register_helper(client, email="DUPLICATE@example.com")
    assert second.status_code == 409


@pytest.mark.parametrize("bad_email", ["not-an-email", "missing-domain@", "@no-user.com", ""])
def test_invalid_email_rejected(test_db, bad_email: str) -> None:
    client, _, _ = test_db
    response = _register_helper(client, email=bad_email)
    assert response.status_code == 422


@pytest.mark.parametrize(
    "weak_password",
    [
        "Short1!",           # too short
        "alllowercase123!",  # missing uppercase
        "ALLUPPERCASE123!",  # missing lowercase
        "NoDigitsHere!!",    # missing digit
        "NoSpecialChar123",  # missing special character
    ],
)
def test_weak_password_rejected(test_db, weak_password: str) -> None:
    client, _, _ = test_db
    response = _register_helper(
        client,
        email="weakpw@example.com",
        password=weak_password,
    )
    assert response.status_code == 422


def test_login_success_and_wrong_password_rejection(test_db) -> None:
    client, _, _ = test_db
    _register_helper(client, email="login@example.com")

    bad_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "WrongPassword123!"},
    )
    assert bad_pw.status_code == 401

    unknown = client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@example.com", "password": VALID_PASSWORD},
    )
    assert unknown.status_code == 401

    good = client.post(
        "/api/v1/auth/login",
        json={"email": "LOGIN@example.com", "password": VALID_PASSWORD},
    )
    assert good.status_code == 200
    assert good.json()["access_token"]
    assert good.json()["user"]["email"] == "login@example.com"


def test_protected_route_requires_valid_non_expired_access_token(test_db) -> None:
    client, session_factory, _ = test_db
    reg = _register_helper(client, email="me@example.com")
    user_id = reg.json()["user"]["id"]
    token = reg.json()["access_token"]

    # Unauthenticated request rejected
    unauth = client.get("/api/v1/auth/me")
    assert unauth.status_code == 401

    # Invalid token rejected
    invalid = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer not.a.valid.jwt"},
    )
    assert invalid.status_code == 401

    # Expired token rejected
    settings = get_settings()
    with session_factory() as db:
        user = db.scalar(select(User).where(User.email == "me@example.com"))
        assert user is not None
        expired_token, _ = create_access_token(
            user_id=user.id,
            email=user.email,
            settings=settings,
            expires_delta=timedelta(seconds=-10),
        )

    expired = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert expired.status_code == 401

    # Valid token succeeds
    ok = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert ok.status_code == 200
    assert ok.json()["id"] == user_id


def test_refresh_token_rotation_csrf_and_reuse_detection(test_db) -> None:
    client, _, _ = test_db
    settings = get_settings()

    reg = _register_helper(client, email="rotate@example.com")
    first_refresh = reg.cookies.get(settings.REFRESH_COOKIE_NAME)
    first_csrf = reg.cookies.get(settings.CSRF_COOKIE_NAME)
    assert first_refresh and first_csrf

    # Missing CSRF header fails with 403
    no_csrf = client.post("/api/v1/auth/refresh")
    assert no_csrf.status_code == 403

    # Valid refresh rotates token
    refreshed = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": first_csrf},
    )
    assert refreshed.status_code == 200
    second_refresh = refreshed.cookies.get(settings.REFRESH_COOKIE_NAME)
    second_csrf = refreshed.cookies.get(settings.CSRF_COOKIE_NAME)
    assert second_refresh and second_refresh != first_refresh
    assert second_csrf

    # Reusing the old rotated refresh token fails AND revokes the active session family
    client.cookies.set(settings.REFRESH_COOKIE_NAME, first_refresh)
    client.cookies.set(settings.CSRF_COOKIE_NAME, first_csrf)
    reused = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": first_csrf},
    )
    assert reused.status_code == 401

    # Even the previously valid second refresh token is now revoked by reuse detection
    client.cookies.set(settings.REFRESH_COOKIE_NAME, second_refresh)
    client.cookies.set(settings.CSRF_COOKIE_NAME, second_csrf)
    after_reuse = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": second_csrf},
    )
    assert after_reuse.status_code == 401


def test_logout_revokes_session_and_prevents_further_refresh(test_db) -> None:
    client, session_factory, _ = test_db
    settings = get_settings()

    reg = _register_helper(client, email="logout@example.com")
    refresh_cookie = reg.cookies.get(settings.REFRESH_COOKIE_NAME)
    csrf_cookie = reg.cookies.get(settings.CSRF_COOKIE_NAME)
    assert refresh_cookie and csrf_cookie

    logout_resp = client.post(
        "/api/v1/auth/logout",
        headers={"X-CSRF-Token": csrf_cookie},
    )
    assert logout_resp.status_code == 200

    with session_factory() as db:
        session_row = db.scalar(
            select(RefreshSession).where(
                RefreshSession.token_hash == hash_refresh_token(refresh_cookie)
            )
        )
        assert session_row is not None
        assert session_row.revoked_at is not None

    # Attempting to reuse the revoked cookie fails
    client.cookies.set(settings.REFRESH_COOKIE_NAME, refresh_cookie)
    client.cookies.set(settings.CSRF_COOKIE_NAME, csrf_cookie)
    refresh_after = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": csrf_cookie},
    )
    assert refresh_after.status_code == 401


def test_user_isolation_between_authenticated_accounts(test_db) -> None:
    client, _, _ = test_db

    user_a = _register_helper(
        client, full_name="Alice User", email="alice@example.com"
    ).json()
    user_b = _register_helper(
        client, full_name="Bob User", email="bob@example.com"
    ).json()

    me_a = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {user_a['access_token']}"},
    )
    me_b = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {user_b['access_token']}"},
    )

    assert me_a.status_code == 200
    assert me_b.status_code == 200
    assert me_a.json()["email"] == "alice@example.com"
    assert me_b.json()["email"] == "bob@example.com"
    assert me_a.json()["id"] != me_b.json()["id"]
