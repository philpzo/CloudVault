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
from app.models.auth_tokens import AuthActionToken, UserIdentity
from app.models.refresh_session import RefreshSession
from app.models.share import Share
from app.models.storage_quota import StorageQuota
from app.models.user import User
from app.schemas.auth import UserResponse
from app.services.email_service import (
    send_password_reset_email,
    send_verification_email,
)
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


def issue_session_for_user(
    *,
    db: Session,
    user: User,
    settings: Settings,
) -> IssuedAuthSession:
    """Public wrapper to issue access and rotating refresh tokens for a verified user."""
    return _issue_session_tokens(db=db, user=user, settings=settings)


def to_user_response(db: Session, user: User) -> UserResponse:
    """Serialize a User ORM object including verified status and linked auth providers."""
    linked = list(
        db.scalars(
            select(UserIdentity.provider)
            .where(UserIdentity.user_id == user.id)
            .order_by(UserIdentity.provider.asc())
        )
    )
    providers: list[str] = []
    if user.password_hash is not None:
        providers.append("password")
    for provider in linked:
        if provider not in providers:
            providers.append(provider)

    base = UserResponse.model_validate(user)
    return base.model_copy(
        update={
            "email_verified": bool(user.email_verified),
            "has_password": bool(user.password_hash),
            "auth_providers": providers,
        }
    )


def activate_recipient_shares_for_user(
    *,
    db: Session,
    user: User,
    activate_pending_verification: bool,
) -> int:
    """Attach recipient shares matching the user's normalized email and optionally activate pending invites."""
    normalized = normalize_email(user.email)
    shares = list(
        db.scalars(
            select(Share).where(
                Share.recipient_email == normalized,
                Share.revoked_at.is_(None),
            )
        )
    )
    updated_count = 0
    for share in shares:
        changed = False
        if share.recipient_user_id is None:
            share.recipient_user_id = user.id
            changed = True
        if activate_pending_verification and share.invitation_status == "pending_verification":
            share.invitation_status = "active"
            changed = True
        if changed:
            updated_count += 1
    if updated_count > 0:
        db.flush()
    return updated_count


def _create_auth_action_token(
    *,
    db: Session,
    user: User,
    purpose: str,
    expires_minutes: int,
) -> str:
    """Invalidate prior unused tokens for (user, purpose) and store a single-use hashed token."""
    now = _utc_now()
    db.execute(
        update(AuthActionToken)
        .where(
            AuthActionToken.user_id == user.id,
            AuthActionToken.purpose == purpose,
            AuthActionToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    raw_token = generate_opaque_token()
    db.add(
        AuthActionToken(
            user_id=user.id,
            purpose=purpose,
            token_hash=hash_refresh_token(raw_token),
            target_email=normalize_email(user.email),
            expires_at=now + timedelta(minutes=expires_minutes),
        )
    )
    db.flush()
    return raw_token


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
        email_verified=False,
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

    activate_recipient_shares_for_user(
        db=db,
        user=user,
        activate_pending_verification=False,
    )
    verify_token = _create_auth_action_token(
        db=db,
        user=user,
        purpose="verify_email",
        expires_minutes=settings.EMAIL_VERIFICATION_EXPIRE_MINUTES,
    )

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
    issued = _issue_session_tokens(db=db, user=user, settings=settings)
    send_verification_email(
        settings=settings,
        to_email=user.email,
        full_name=user.full_name,
        raw_token=verify_token,
    )
    return issued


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

    if user is None or not user.password_hash:
        verify_password(password, _DUMMY_ARGON2_HASH)
        account_login_lockout.record_failure(
            lockout_key, settings.LOGIN_FAILURE_WINDOW_SECONDS
        )
        record_security_event(
            db if user is not None else None,
            user_id=user.id if user is not None else None,
            category="auth",
            action="login_failed",
            outcome="denied",
            detail=(
                "Authentication failed for passwordless account."
                if user is not None
                else "Authentication failed for unrecognized email."
            ),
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

    activate_recipient_shares_for_user(
        db=db,
        user=user,
        activate_pending_verification=bool(user.email_verified),
    )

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


def request_email_verification(
    *,
    db: Session,
    user: User,
    settings: Settings,
    ip_address: str | None = None,
) -> bool:
    """Issue a new email verification token and send verification email if unverified."""
    if user.email_verified:
        return False
    raw_token = _create_auth_action_token(
        db=db,
        user=user,
        purpose="verify_email",
        expires_minutes=settings.EMAIL_VERIFICATION_EXPIRE_MINUTES,
    )
    record_security_event(
        db,
        user_id=user.id,
        category="auth",
        action="email_verification_requested",
        outcome="success",
        detail=f"Issued verification link for {user.email}.",
        ip_address=ip_address,
    )
    db.commit()
    send_verification_email(
        settings=settings,
        to_email=user.email,
        full_name=user.full_name,
        raw_token=raw_token,
    )
    return True


def confirm_email_verification(
    *,
    db: Session,
    raw_token: str,
    ip_address: str | None = None,
) -> User:
    """Validate and consume single-use email verification token, activating pending invitations."""
    now = _utc_now()
    token_hash = hash_refresh_token(raw_token)
    token_record = db.scalar(
        select(AuthActionToken).where(
            AuthActionToken.token_hash == token_hash,
            AuthActionToken.purpose == "verify_email",
        )
    )
    if (
        token_record is None
        or token_record.used_at is not None
        or _ensure_utc(token_record.expires_at) <= now
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification link is invalid or has expired.",
        )

    user = db.scalar(
        select(User)
        .options(selectinload(User.storage_quota))
        .where(User.id == token_record.user_id)
    )
    if user is None or user.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User account not found.",
        )

    token_record.used_at = now
    user.email_verified = True
    user.email_verified_at = user.email_verified_at or now
    activate_recipient_shares_for_user(
        db=db,
        user=user,
        activate_pending_verification=True,
    )
    record_security_event(
        db,
        user_id=user.id,
        category="auth",
        action="email_verified",
        outcome="success",
        detail=f"Verified email identity ({user.email}).",
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(user)
    return user


def request_password_reset(
    *,
    db: Session,
    email: str,
    settings: Settings,
    ip_address: str | None = None,
) -> None:
    """Issue a short-lived password reset token without revealing account existence."""
    normalized = normalize_email(email)
    user = db.scalar(select(User).where(User.email == normalized))
    if user is None or user.account_status != "active":
        return

    raw_token = _create_auth_action_token(
        db=db,
        user=user,
        purpose="reset_password",
        expires_minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES,
    )
    record_security_event(
        db,
        user_id=user.id,
        category="auth",
        action="password_reset_requested",
        outcome="success",
        detail="Issued single-use password reset token.",
        ip_address=ip_address,
    )
    db.commit()
    send_password_reset_email(
        settings=settings,
        to_email=user.email,
        full_name=user.full_name,
        raw_token=raw_token,
    )


def reset_password_with_token(
    *,
    db: Session,
    raw_token: str,
    new_password: str,
    ip_address: str | None = None,
) -> None:
    """Consume single-use reset token, update Argon2id password, and revoke active sessions."""
    now = _utc_now()
    token_hash = hash_refresh_token(raw_token)
    token_record = db.scalar(
        select(AuthActionToken).where(
            AuthActionToken.token_hash == token_hash,
            AuthActionToken.purpose == "reset_password",
        )
    )
    if (
        token_record is None
        or token_record.used_at is not None
        or _ensure_utc(token_record.expires_at) <= now
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset link is invalid or has expired.",
        )

    user = db.get(User, token_record.user_id)
    if user is None or user.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account not found or inactive.",
        )

    token_record.used_at = now
    user.password_hash = hash_password(new_password)
    if not user.email_verified:
        user.email_verified = True
        user.email_verified_at = now
    activate_recipient_shares_for_user(
        db=db,
        user=user,
        activate_pending_verification=True,
    )
    db.execute(
        update(RefreshSession)
        .where(
            RefreshSession.user_id == user.id,
            RefreshSession.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )
    account_login_lockout.clear(f"login:{normalize_email(user.email)}")
    record_security_event(
        db,
        user_id=user.id,
        category="auth",
        action="password_reset_completed",
        outcome="success",
        detail="Password updated via reset token and active sessions revoked.",
        ip_address=ip_address,
    )
    db.commit()


def change_user_password(
    *,
    db: Session,
    user: User,
    current_password: str | None,
    new_password: str,
    ip_address: str | None = None,
) -> None:
    """Update password for an authenticated user and revoke existing refresh sessions."""
    now = _utc_now()
    if user.password_hash is not None:
        if not current_password or not verify_password(current_password, user.password_hash):
            record_security_event(
                db,
                user_id=user.id,
                category="auth",
                action="password_change_failed",
                outcome="denied",
                detail="Incorrect current password provided.",
                ip_address=ip_address,
            )
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Current password is incorrect.",
            )

    user.password_hash = hash_password(new_password)
    db.execute(
        update(RefreshSession)
        .where(
            RefreshSession.user_id == user.id,
            RefreshSession.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )
    account_login_lockout.clear(f"login:{normalize_email(user.email)}")
    record_security_event(
        db,
        user_id=user.id,
        category="auth",
        action="password_changed",
        outcome="success",
        detail="User updated password and rotated refresh sessions.",
        ip_address=ip_address,
    )
    db.commit()
