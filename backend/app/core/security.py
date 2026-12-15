"""Cryptographic primitives, password validation, JWT helpers, and auth rate limiting."""

import hashlib
import secrets
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import HTTPException, Request, status

from app.core.config import Settings, get_settings

_password_hasher = PasswordHasher(
    time_cost=2,
    memory_cost=19456,
    parallelism=1,
    hash_len=32,
    salt_len=16,
)


class TokenValidationError(Exception):
    """Raised when an access token is invalid, malformed, or expired."""


def normalize_email(email: str) -> str:
    """Normalize email addresses consistently for lookup and uniqueness."""
    return email.strip().lower()


def validate_password_strength(password: str) -> str:
    """Enforce baseline password complexity requirements."""
    if len(password) < 10:
        raise ValueError("Password must be at least 10 characters long.")
    if len(password) > 128:
        raise ValueError("Password must not exceed 128 characters.")
    if not any(ch.isupper() for ch in password):
        raise ValueError("Password must contain at least one uppercase letter.")
    if not any(ch.islower() for ch in password):
        raise ValueError("Password must contain at least one lowercase letter.")
    if not any(ch.isdigit() for ch in password):
        raise ValueError("Password must contain at least one digit.")
    if not any(not ch.isalnum() for ch in password):
        raise ValueError("Password must contain at least one special character.")
    return password


def hash_password(plain_password: str) -> str:
    """Hash a plain-text password with Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plain-text password against an Argon2 hash."""
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    """Return True if an Argon2 hash should be upgraded to current parameters."""
    return _password_hasher.check_needs_rehash(password_hash)


def create_access_token(
    *,
    user_id: uuid.UUID,
    email: str,
    settings: Settings,
    expires_delta: timedelta | None = None,
) -> tuple[str, int]:
    """Create a signed short-lived access JWT and return (token, expires_in_seconds)."""
    now = datetime.now(timezone.utc)
    delta = expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    expires_at = now + delta

    payload: dict[str, Any] = {
        "sub": str(user_id),
        "email": email,
        "type": "access",
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    token = jwt.encode(
        payload,
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    return token, max(int(delta.total_seconds()), 1)


def decode_access_token(token: str, settings: Settings) -> dict[str, Any]:
    """Validate JWT signature, expiry, issuer, audience, and required claims."""
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            issuer=settings.JWT_ISSUER,
            audience=settings.JWT_AUDIENCE,
            options={
                "require": ["sub", "exp", "iat", "iss", "aud", "jti", "type"],
                "verify_exp": True,
            },
        )
    except jwt.InvalidTokenError as exc:
        raise TokenValidationError("Invalid or expired access token.") from exc

    if payload.get("type") != "access":
        raise TokenValidationError("Invalid token type.")

    try:
        uuid.UUID(str(payload["sub"]))
    except ValueError as exc:
        raise TokenValidationError("Malformed subject claim.") from exc

    return payload


def generate_opaque_token() -> str:
    """Generate a high-entropy opaque refresh token."""
    return secrets.token_urlsafe(48)


def hash_refresh_token(raw_token: str) -> str:
    """Hash a raw refresh token with SHA-256 before database persistence."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_csrf_token() -> str:
    """Generate a CSPRNG token for double-submit CSRF cookie verification."""
    return secrets.token_urlsafe(32)


def verify_csrf_tokens(cookie_token: str | None, header_token: str | None) -> bool:
    """Verify double-submit CSRF cookie and header match in constant time."""
    if not cookie_token or not header_token:
        return False
    return secrets.compare_digest(cookie_token, header_token)


class SlidingWindowRateLimiter:
    """Sliding-window in-memory rate limiter supporting counting and lockout tracking."""

    MAX_TRACKED_KEYS = 10_000

    def __init__(self) -> None:
        self._attempts: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def _prune(self, bucket: deque[float], cutoff: float) -> None:
        while bucket and bucket[0] < cutoff:
            bucket.popleft()

    def _evict_if_full(self, now: float, window_seconds: int) -> None:
        if len(self._attempts) < self.MAX_TRACKED_KEYS:
            return
        cutoff = now - window_seconds
        stale_keys = [
            k for k, bucket in self._attempts.items() if not bucket or bucket[-1] < cutoff
        ]
        for k in stale_keys:
            self._attempts.pop(k, None)
        while len(self._attempts) >= self.MAX_TRACKED_KEYS:
            oldest_key = next(iter(self._attempts))
            self._attempts.pop(oldest_key, None)

    def check(
        self,
        key: str,
        max_attempts: int,
        window_seconds: int,
        detail: str = "Too many authentication attempts. Please try again shortly.",
    ) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            if key not in self._attempts:
                self._evict_if_full(now, window_seconds)
            bucket = self._attempts[key]
            self._prune(bucket, cutoff)
            if len(bucket) >= max_attempts:
                retry_after = max(1, int(window_seconds - (now - bucket[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=detail,
                    headers={"Retry-After": str(retry_after)},
                )
            bucket.append(now)

    def ensure_within_limit(
        self,
        key: str,
        max_attempts: int,
        window_seconds: int,
        detail: str = "Too many failed login attempts. Account temporarily throttled.",
    ) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._attempts.get(key)
            if not bucket:
                return
            self._prune(bucket, cutoff)
            if len(bucket) >= max_attempts:
                retry_after = max(1, int(window_seconds - (now - bucket[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=detail,
                    headers={"Retry-After": str(retry_after)},
                )

    def record_failure(self, key: str, window_seconds: int) -> int:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._attempts[key]
            self._prune(bucket, cutoff)
            bucket.append(now)
            return len(bucket)

    def clear(self, key: str) -> None:
        with self._lock:
            self._attempts.pop(key, None)

    def reset(self) -> None:
        with self._lock:
            self._attempts.clear()


AuthRateLimiter = SlidingWindowRateLimiter

auth_rate_limiter = SlidingWindowRateLimiter()
account_login_lockout = SlidingWindowRateLimiter()
public_share_rate_limiter = SlidingWindowRateLimiter()
api_rate_limiter = SlidingWindowRateLimiter()


def enforce_auth_rate_limit(request: Request) -> None:
    """FastAPI dependency enforcing rate limits on sensitive auth endpoints."""
    settings = get_settings()
    client_ip = request.client.host if request.client else "unknown"
    key = f"{request.url.path}:{client_ip}"
    auth_rate_limiter.check(
        key=key,
        max_attempts=settings.AUTH_RATE_LIMIT_MAX_ATTEMPTS,
        window_seconds=settings.AUTH_RATE_LIMIT_WINDOW_SECONDS,
    )


def enforce_public_share_rate_limit(request: Request) -> None:
    """FastAPI dependency protecting public share routes from brute-force or abuse."""
    settings = get_settings()
    client_ip = request.client.host if request.client else "unknown"
    key = f"public_share:{client_ip}"
    public_share_rate_limiter.check(
        key=key,
        max_attempts=settings.PUBLIC_SHARE_RATE_LIMIT_MAX_ATTEMPTS,
        window_seconds=settings.PUBLIC_SHARE_RATE_LIMIT_WINDOW_SECONDS,
        detail="Too many share requests. Please slow down and try again shortly.",
    )
