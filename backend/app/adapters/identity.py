"""Modular identity adapter boundary supporting Local JWT auth and Amazon Cognito."""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from threading import Lock
from typing import Any
import time

import jwt
from jwt import PyJWKClient, PyJWKSet

from app.core.config import Settings
from app.core.security import TokenValidationError, decode_access_token


@dataclass(frozen=True, slots=True)
class IdentityClaims:
    """Normalized identity claims extracted from an authenticated access token."""

    subject: str
    email: str | None
    full_name: str | None
    provider: str
    token_use: str
    raw_claims: dict[str, Any]


class IdentityAdapter(ABC):
    """Abstract identity verification contract for Local JWT and Amazon Cognito."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Return identifier for active identity backend ('local' or 'cognito')."""

    @abstractmethod
    def verify_access_token(self, token: str) -> IdentityClaims:
        """Validate token signature, issuer, audience, and expiry."""


class LocalIdentityAdapter(IdentityAdapter):
    """Default local Argon2id + HS256 JWT identity verifier."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    @property
    def provider_name(self) -> str:
        return "local"

    def verify_access_token(self, token: str) -> IdentityClaims:
        payload = decode_access_token(token, self._settings)
        return IdentityClaims(
            subject=str(payload["sub"]),
            email=payload.get("email"),
            full_name=payload.get("full_name"),
            provider="local",
            token_use="access",
            raw_claims=payload,
        )


class CognitoIdentityAdapter(IdentityAdapter):
    """Amazon Cognito RS256 OIDC/JWKS token verifier with production-grade caching.

    Features:
    - In-memory JWKS cache with configurable TTL (default 1 hour)
    - Thread-safe cache invalidation
    - Clock skew tolerance for distributed systems
    - Offline testability via signing_key_override
    - Comprehensive token validation (exp, iss, aud/client_id, token_use)
    """

    # JWKS cache TTL (1 hour default) — matches Cognito key rotation interval
    JWKS_CACHE_TTL_SECONDS = 3600
    # Clock skew tolerance (seconds) for exp/iat validation
    CLOCK_SKEW_TOLERANCE_SECONDS = 60

    def __init__(
        self,
        settings: Settings,
        *,
        jwk_client: PyJWKClient | None = None,
        signing_key_override: Any | None = None,
        jwks_cache_ttl_seconds: int | None = None,
    ) -> None:
        if not settings.AWS_COGNITO_USER_POOL_ID or not settings.AWS_COGNITO_CLIENT_ID:
            raise ValueError(
                "AWS_COGNITO_USER_POOL_ID and AWS_COGNITO_CLIENT_ID must be configured for Cognito."
            )
        self._region = settings.AWS_REGION
        self._user_pool_id = settings.AWS_COGNITO_USER_POOL_ID
        self._client_id = settings.AWS_COGNITO_CLIENT_ID
        self._issuer = (
            settings.AWS_COGNITO_ISSUER
            or f"https://cognito-idp.{self._region}.amazonaws.com/{self._user_pool_id}"
        )
        self._jwks_url = f"{self._issuer.rstrip('/')}/.well-known/jwks.json"
        self._signing_key_override = signing_key_override

        # Production JWKS cache
        self._jwks_cache: tuple[PyJWKSet, float] | None = None
        self._cache_lock = Lock()
        self._cache_ttl_seconds = jwks_cache_ttl_seconds or self.JWKS_CACHE_TTL_SECONDS

        # Optional injected client for testing
        self._jwk_client = jwk_client

    @property
    def provider_name(self) -> str:
        return "cognito"

    @property
    def issuer(self) -> str:
        return self._issuer

    @property
    def jwks_url(self) -> str:
        return self._jwks_url

    def _get_jwk_set(self) -> PyJWKSet:
        """Get JWKS with caching and thread-safe refresh."""
        now = time.time()

        # Check cache
        with self._cache_lock:
            if self._jwks_cache is not None:
                jwk_set, cached_at = self._jwks_cache
                if now - cached_at < self._cache_ttl_seconds:
                    return jwk_set

            # Cache miss or expired — fetch fresh
            if self._jwk_client is None:
                self._jwk_client = PyJWKClient(self._jwks_url)
            jwk_set = self._jwk_client.get_jwk_set()
            self._jwks_cache = (jwk_set, now)
            return jwk_set

    def _resolve_signing_key(self, token: str) -> Any:
        """Resolve signing key from cached JWKS or override."""
        if self._signing_key_override is not None:
            return self._signing_key_override

        jwk_set = self._get_jwk_set()
        return jwk_set.get_signing_key_from_jwt(token).key

    def invalidate_jwks_cache(self) -> None:
        """Force JWKS cache invalidation (e.g., on key rotation event)."""
        with self._cache_lock:
            self._jwks_cache = None

    def verify_access_token(self, token: str) -> IdentityClaims:
        """Validate Cognito access or ID token with production safeguards."""
        try:
            key = self._resolve_signing_key(token)
            payload = jwt.decode(
                token,
                key,
                algorithms=["RS256"],
                issuer=self._issuer,
                options={
                    "require": ["sub", "exp", "iat", "iss", "token_use"],
                    "verify_exp": True,
                    "verify_aud": False,  # We validate aud/client_id manually per token_use
                    "leeway": self.CLOCK_SKEW_TOLERANCE_SECONDS,
                },
            )
        except jwt.ExpiredSignatureError as exc:
            raise TokenValidationError("Cognito token has expired.") from exc
        except jwt.InvalidIssuerError as exc:
            raise TokenValidationError("Cognito token issuer mismatch.") from exc
        except jwt.InvalidTokenError as exc:
            raise TokenValidationError("Invalid or malformed Cognito token.") from exc

        token_use = str(payload.get("token_use", ""))
        if token_use not in {"access", "id"}:
            raise TokenValidationError("Unsupported Cognito token_use claim.")

        # Validate audience based on token type
        if token_use == "access":
            if payload.get("client_id") != self._client_id:
                raise TokenValidationError("Cognito access token client_id mismatch.")
        elif token_use == "id":
            if payload.get("aud") != self._client_id:
                raise TokenValidationError("Cognito ID token audience mismatch.")

        # Extract normalized claims
        return IdentityClaims(
            subject=str(payload["sub"]),
            email=payload.get("email"),
            full_name=payload.get("name"),
            provider="cognito",
            token_use=token_use,
            raw_claims=payload,
        )


def get_identity_adapter(settings: Settings) -> IdentityAdapter:
    """Select active IdentityAdapter based on IDENTITY_PROVIDER setting."""
    if settings.IDENTITY_PROVIDER == "cognito":
        return CognitoIdentityAdapter(settings)
    return LocalIdentityAdapter(settings)
