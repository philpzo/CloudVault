"""Modular identity adapter boundary supporting Local JWT auth and Amazon Cognito."""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any

import jwt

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
    """Amazon Cognito RS256 OIDC/JWKS token verifier (AWS-ready; offline testable)."""

    def __init__(
        self,
        settings: Settings,
        *,
        jwk_client: jwt.PyJWKClient | None = None,
        signing_key_override: Any | None = None,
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

    def _resolve_signing_key(self, token: str) -> Any:
        if self._signing_key_override is not None:
            return self._signing_key_override
        if self._jwk_client is None:
            self._jwk_client = jwt.PyJWKClient(self._jwks_url)
        return self._jwk_client.get_signing_key_from_jwt(token).key

    def verify_access_token(self, token: str) -> IdentityClaims:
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
                    "verify_aud": False,
                },
            )
        except jwt.InvalidTokenError as exc:
            raise TokenValidationError("Invalid or expired Cognito token.") from exc

        token_use = str(payload.get("token_use", ""))
        if token_use not in {"access", "id"}:
            raise TokenValidationError("Unsupported Cognito token_use claim.")

        if token_use == "access" and payload.get("client_id") != self._client_id:
            raise TokenValidationError("Cognito access token client_id mismatch.")
        if token_use == "id" and payload.get("aud") != self._client_id:
            raise TokenValidationError("Cognito ID token audience mismatch.")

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
