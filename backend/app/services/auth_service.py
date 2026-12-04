"""Authentication, Argon2 password verification, and refresh-session rotation service."""

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from app.core.config import Settings
from app.core.security import (
    account_login_lockout,
    create_access_token,
    generate_opaque_token,
    hash_password,
    hash_refresh_token,
    normalize_email,
    password_needs_rehash,
    verify_password,
)
from app.models.refresh_session import RefreshSession
from app.models.storage_quota import StorageQuota
from app.models.user import User
from app.services.security_log_service import record_security_event

# Precomputed Argon2id dummy hash used to equalize timing when email does not exist.
_DUMMY_ARGON2_HASH = hash_password("CloudVault-Dummy-Timing-Equalizer-2026!")


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


@dataclass(slots=True)
class IssuedAuthSession:
    """Result of an authentication or refresh rotation operation."""

    user: User
    access_token: str
    expires_in: int
    raw_refresh_token: str


def _issue_session_tokens(
    *,
    db: Session,
    user: User,
    settings: Settings,
) -> IssuedAuthSession:
    access_token, expires_in = create_access_token(
        user_id=user.id,
        email=user.email,
        settings=settings,
    )
    raw_refresh = generate_opaque_token()
    refresh_expires_at = _utc_now() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)

    refresh_session = RefreshSession(
        user_id=user.id,
        token_hash=hash_refresh_token(raw_refresh),
        expires_at=refresh_expires_at,
    )
    db.add(refresh_session)
    db.commit()
    db.refresh(user)

    return IssuedAuthSession(
        user=user,
        access_token=access_token,
        expires_in=expires_in,
        raw_refresh_token=raw_refresh,
    )


def register_user(
    *,
    db: Session,
    full_name: str,
    email: str,
    password: str,
    settings: Settings,
    ip_address: str | None = None,
) -> IssuedAuthSession:
    """Register a new user, allocate default storage quota, and issue tokens."""
    normalized = normalize_email(email)

    existing = db.scalar(select(User).where(User.email == normalized))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    user = User(
        full_name=" ".join(full_name.strip().split()),
        email=normalized,
        password_hash=hash_password(password),
        account_status="active",
    )
    db.add(user)
    db.flush()

    quota = StorageQuota(
        user_id=user.id,
        max_storage_bytes=settings.DEFAULT_STORAGE_QUOTA_BYTES,
        used_storage_bytes=0,
    )
    db.add(quota)
    db.flush()

    # Load storage_quota eagerly before returning
    user.storage_quota = quota
    record_security_event(
        db,
        user_id=user.id,
        category="auth",
        action="user_registered",
        outcome="success",
        detail=f"Registered account ({user.email}).",
        ip_address=ip_address,
    )
    return _issue_session_tokens(db=db, user=user, settings=settings)


def authenticate_user(
    *,
    db: Session,
    email: str,
    password: str,
    settings: Settings,
    ip_address: str | None = None,
) -> IssuedAuthSession:
    """Verify user credentials with Argon2, per-account brute-force protection, and session issuance."""
    normalized = normalize_email(email)
    lockout_key = f"login:{normalized}"

    try:
        account_login_lockout.ensure_within_limit(
            key=lockout_key,
            max_attempts=settings.LOGIN_FAILURE_MAX_ATTEMPTS,
            window_seconds=settings.LOGIN_FAILURE_WINDOW_SECONDS,
            detail="Too many failed login attempts for this account. Please wait and try again.",
        )
    except HTTPException:
        existing_uid = db.scalar(select(User.id).where(User.email == normalized))
        record_security_event(
            db if existing_uid is not None else None,
            user_id=existing_uid,
            category="security",
            action="login_brute_force_locked",
            outcome="denied",
            detail=f"Blocked login attempt for locked account ({normalized}).",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise

    stmt = (
        select(User)
        .options(selectinload(User.storage_quota))
        .where(User.email == normalized)
    )
    user = db.scalar(stmt)

    if user is None:
        verify_password(password, _DUMMY_ARGON2_HASH)
        account_login_lockout.record_failure(
            lockout_key, settings.LOGIN_FAILURE_WINDOW_SECONDS
        )
        record_security_event(
            None,
            user_id=None,
            category="auth",
            action="login_failed",
            outcome="denied",
            detail="Authentication failed for unrecognized email.",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not verify_password(password, user.password_hash):
        account_login_lockout.record_failure(
            lockout_key, settings.LOGIN_FAILURE_WINDOW_SECONDS
        )
        record_security_event(
            db,
            user_id=user.id,
            category="auth",
            action="login_failed",
            outcome="denied",
            detail="Authentication failed due to invalid password.",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if user.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is not active.",
        )

    account_login_lockout.clear(lockout_key)

    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)

    record_security_event(
        db,
        user_id=user.id,
        category="auth",
        action="login_success",
        outcome="success",
        detail="User authenticated successfully.",
        ip_address=ip_address,
    )
    return _issue_session_tokens(db=db, user=user, settings=settings)


def rotate_refresh_session(
    *,
    db: Session,
    raw_refresh_token: str,
    settings: Settings,
) -> IssuedAuthSession:
    """Validate and rotate an opaque refresh session, detecting token reuse."""
    token_hash = hash_refresh_token(raw_refresh_token)
    session_record = db.scalar(
        select(RefreshSession).where(RefreshSession.token_hash == token_hash)
    )

    if session_record is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh session.",
        )

    now = _utc_now()

    if session_record.revoked_at is not None:
        # Refresh token reuse detected: revoke all active sessions for this user.
        db.execute(
            update(RefreshSession)
            .where(
                RefreshSession.user_id == session_record.user_id,
                RefreshSession.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        record_security_event(
            db,
            user_id=session_record.user_id,
            action="refresh_token_reuse_detected",
            outcome="denied",
            detail="Detected reuse of revoked refresh session; revoked active session family.",
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh session has been revoked.",
        )

    if _ensure_utc(session_record.expires_at) <= now:
        session_record.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh session has expired.",
        )

    user = db.scalar(
        select(User)
        .options(selectinload(User.storage_quota))
        .where(User.id == session_record.user_id)
    )
    if user is None or user.account_status != "active":
        session_record.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is unavailable.",
        )

    session_record.revoked_at = now
    db.flush()

    return _issue_session_tokens(db=db, user=user, settings=settings)


def revoke_refresh_session(
    *,
    db: Session,
    raw_refresh_token: str,
    ip_address: str | None = None,
) -> None:
    """Revoke an active refresh session on logout and record audit event."""
    token_hash = hash_refresh_token(raw_refresh_token)
    session_record = db.scalar(
        select(RefreshSession).where(RefreshSession.token_hash == token_hash)
    )
    if session_record is not None and session_record.revoked_at is None:
        session_record.revoked_at = _utc_now()
        record_security_event(
            db,
            user_id=session_record.user_id,
            category="auth",
            action="logout",
            outcome="success",
            detail="User logged out and refresh session revoked.",
            ip_address=ip_address,
        )
