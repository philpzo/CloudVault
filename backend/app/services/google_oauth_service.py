"""Google OAuth 2.0 / OpenID Connect authorization-code + PKCE service."""

import base64
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import hash_refresh_token, normalize_email
from app.models.auth_tokens import AuthActionToken, OAuthState, UserIdentity
from app.models.refresh_session import RefreshSession
from app.models.storage_quota import StorageQuota
from app.models.user import User
from app.services.auth_service import (
    IssuedAuthSession,
    activate_recipient_shares_for_user,
    issue_session_for_user,
)
from app.services.security_log_service import record_security_event

GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = ("https://accounts.google.com", "accounts.google.com")

_jwks_client_singleton: jwt.PyJWKClient | None = None


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _get_jwks_client() -> jwt.PyJWKClient:
    global _jwks_client_singleton
    if _jwks_client_singleton is None:
        _jwks_client_singleton = jwt.PyJWKClient(
            GOOGLE_JWKS_URL,
            cache_jwk_set=True,
            lifespan=3600,
        )
    return _jwks_client_singleton


@dataclass(slots=True)
class GoogleUserInfo:
    """Verified Google OIDC identity claims."""

    subject: str
    email: str
    email_verified: bool
    full_name: str


def is_google_oauth_configured(settings: Settings) -> bool:
    """Return True when Google OAuth client ID, secret, and redirect URI are set."""
    return bool(
        (settings.GOOGLE_CLIENT_ID or "").strip()
        and (settings.GOOGLE_CLIENT_SECRET or "").strip()
        and (settings.GOOGLE_REDIRECT_URI or "").strip()
    )


def sanitize_next_path(next_path: str | None) -> str | None:
    """Allow only safe app-relative redirect paths and reject open redirects."""
    if not next_path:
        return None
    cleaned = next_path.strip()
    if not cleaned.startswith("/") or cleaned.startswith("//") or "\\" in cleaned:
        return None
    if "\r" in cleaned or "\n" in cleaned:
        return None
    return cleaned[:500]


def _build_pkce_pair() -> tuple[str, str]:
    code_verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
    code_challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return code_verifier, code_challenge


def start_google_oauth(
    *,
    db: Session,
    settings: Settings,
    next_path: str | None = None,
) -> str:
    """Create single-use state/nonce/PKCE record and return Google OAuth consent URL."""
    if not is_google_oauth_configured(settings):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Continue with Google is not configured on this server.",
        )

    raw_state = secrets.token_urlsafe(32)
    raw_nonce = secrets.token_urlsafe(32)
    code_verifier, code_challenge = _build_pkce_pair()
    now = _utc_now()
    redirect_uri = (settings.GOOGLE_REDIRECT_URI or "").strip()

    state_record = OAuthState(
        provider="google",
        state_hash=hash_refresh_token(raw_state),
        nonce=raw_nonce,
        code_verifier=code_verifier,
        redirect_uri=redirect_uri,
        next_path=sanitize_next_path(next_path),
        expires_at=now + timedelta(minutes=10),
    )
    db.add(state_record)
    db.flush()

    params = {
        "client_id": (settings.GOOGLE_CLIENT_ID or "").strip(),
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": raw_state,
        "nonce": raw_nonce,
        "code_challenge": code_challenge,
        "code_challenge_method": "S256",
        "access_type": "online",
        "prompt": "select_account",
    }
    return f"{GOOGLE_AUTH_ENDPOINT}?{urlencode(params)}"


def exchange_google_code(
    *,
    code: str,
    code_verifier: str,
    redirect_uri: str,
    settings: Settings,
) -> dict:
    """Exchange Google authorization code for OIDC token payload server-side."""
    payload = {
        "client_id": (settings.GOOGLE_CLIENT_ID or "").strip(),
        "client_secret": (settings.GOOGLE_CLIENT_SECRET or "").strip(),
        "code": code,
        "code_verifier": code_verifier,
        "redirect_uri": redirect_uri,
        "grant_type": "authorization_code",
    }
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(GOOGLE_TOKEN_ENDPOINT, data=payload)
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach Google authentication server.",
        ) from exc

    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google authorization code exchange failed.",
        )
    data = resp.json()
    if not isinstance(data, dict) or not data.get("id_token"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google response did not include an ID token.",
        )
    return data


def verify_google_id_token(
    *,
    id_token: str,
    expected_nonce: str,
    settings: Settings,
) -> GoogleUserInfo:
    """Validate Google ID token RS256 signature, issuer, audience, expiry, nonce, and verified email."""
    client_id = (settings.GOOGLE_CLIENT_ID or "").strip()
    try:
        signing_key = _get_jwks_client().get_signing_key_from_jwt(id_token)
        claims = jwt.decode(
            id_token,
            signing_key.key,
            algorithms=["RS256"],
            audience=client_id,
            options={
                "require": ["sub", "email", "exp", "iat", "iss", "aud", "nonce"],
                "verify_exp": True,
            },
        )
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Google identity token.",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to verify Google token signing key.",
        ) from exc

    if str(claims.get("iss")) not in GOOGLE_ISSUERS:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Google token issuer.",
        )
    if not secrets.compare_digest(str(claims.get("nonce", "")), expected_nonce):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google OIDC nonce validation failed.",
        )
    if claims.get("email_verified") is not True:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Google account email address is not verified.",
        )

    email = normalize_email(str(claims["email"]))
    subject = str(claims["sub"]).strip()
    if not email or not subject:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google identity claims are incomplete.",
        )

    raw_name = str(claims.get("name") or "").strip()
    fallback_name = email.split("@")[0][:120]
    full_name = raw_name[:120] if len(raw_name) >= 2 else fallback_name
    if len(full_name) < 2:
        full_name = "CloudVault User"

    return GoogleUserInfo(
        subject=subject,
        email=email,
        email_verified=True,
        full_name=full_name,
    )


def complete_google_oauth(
    *,
    db: Session,
    settings: Settings,
    code: str,
    state: str,
    ip_address: str | None = None,
) -> tuple[IssuedAuthSession, str | None]:
    """Complete Google OAuth callback, prevent unverified account takeover, and issue CloudVault session."""
    if not is_google_oauth_configured(settings):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Continue with Google is not configured on this server.",
        )

    now = _utc_now()
    state_hash = hash_refresh_token(state)
    state_record = db.scalar(
        select(OAuthState).where(
            OAuthState.state_hash == state_hash,
            OAuthState.provider == "google",
        )
    )
    if state_record is None or state_record.used_at is not None:
        record_security_event(
            db,
            user_id=None,
            category="auth",
            action="google_oauth_rejected",
            outcome="denied",
            detail="Invalid or already-used Google OAuth state parameter.",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Google sign-in session. Please try again.",
        )

    if _ensure_utc(state_record.expires_at) <= now:
        state_record.used_at = now
        db.flush()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google sign-in session expired. Please try again.",
        )

    # Consume state atomically before calling external endpoints to block replay.
    state_record.used_at = now
    db.flush()

    token_data = exchange_google_code(
        code=code,
        code_verifier=state_record.code_verifier,
        redirect_uri=state_record.redirect_uri,
        settings=settings,
    )
    info = verify_google_id_token(
        id_token=str(token_data["id_token"]),
        expected_nonce=state_record.nonce,
        settings=settings,
    )

    identity = db.scalar(
        select(UserIdentity).where(
            UserIdentity.provider == "google",
            UserIdentity.provider_subject == info.subject,
        )
    )

    if identity is not None:
        user = db.get(User, identity.user_id)
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Linked CloudVault account no longer exists.",
            )
        if user.account_status != "active":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is inactive or suspended.",
            )
        identity.provider_email = info.email
        identity.email_verified = True
        identity.last_login_at = now
        if not user.email_verified:
            user.email_verified = True
            user.email_verified_at = now
    else:
        existing_user = db.scalar(select(User).where(User.email == info.email))
        if existing_user is not None:
            if existing_user.account_status != "active":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Account is inactive or suspended.",
                )
            # Pre-account-takeover safeguard: if local password account was NEVER verified,
            # clear its unverified password and revoke unverified sessions so an attacker who
            # pre-registered that email cannot keep password access after the owner logs in via Google.
            if not existing_user.email_verified:
                existing_user.password_hash = None
                db.execute(
                    update(RefreshSession)
                    .where(
                        RefreshSession.user_id == existing_user.id,
                        RefreshSession.revoked_at.is_(None),
                    )
                    .values(revoked_at=now)
                )
                db.execute(
                    update(AuthActionToken)
                    .where(
                        AuthActionToken.user_id == existing_user.id,
                        AuthActionToken.used_at.is_(None),
                    )
                    .values(used_at=now)
                )
                record_security_event(
                    db,
                    user_id=existing_user.id,
                    category="auth",
                    action="oauth_linked_unverified_account_reset",
                    outcome="warning",
                    detail="Cleared unverified local password before linking verified Google account.",
                    ip_address=ip_address,
                )

            existing_user.email_verified = True
            existing_user.email_verified_at = existing_user.email_verified_at or now
            user = existing_user
        else:
            user = User(
                full_name=info.full_name,
                email=info.email,
                password_hash=None,
                account_status="active",
                email_verified=True,
                email_verified_at=now,
            )
            db.add(user)
            db.flush()
            db.add(
                StorageQuota(
                    user_id=user.id,
                    max_storage_bytes=settings.DEFAULT_STORAGE_QUOTA_BYTES,
                    used_storage_bytes=0,
                )
            )

        db.add(
            UserIdentity(
                user_id=user.id,
                provider="google",
                provider_subject=info.subject,
                provider_email=info.email,
                email_verified=True,
                last_login_at=now,
            )
        )
        db.flush()

    activate_recipient_shares_for_user(
        db=db,
        user=user,
        activate_pending_verification=True,
    )

    record_security_event(
        db,
        user_id=user.id,
        category="auth",
        action="google_login",
        outcome="success",
        detail="User authenticated via Google OIDC.",
        ip_address=ip_address,
    )
    session = issue_session_for_user(db=db, user=user, settings=settings)
    return session, state_record.next_path
