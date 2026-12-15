"""Shared FastAPI dependencies for authentication and database access."""

import uuid

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.adapters.identity import IdentityClaims, get_identity_adapter
from app.adapters.storage import StorageAdapter, get_storage_adapter_for_settings
from app.core.config import Settings, get_settings
from app.core.security import TokenValidationError, normalize_email
from app.database.session import get_db
from app.models.user import User
from app.services.security_log_service import record_security_event

bearer_scheme = HTTPBearer(auto_error=False)


def _resolve_user_from_claims(
    db: Session, claims: IdentityClaims, *, with_quota: bool = False
) -> User | None:
    """Look up an active User matching verified identity claims (UUID subject or email)."""
    query = select(User)
    if with_quota:
        query = query.options(selectinload(User.storage_quota))
    try:
        user_id = uuid.UUID(claims.subject)
        user = db.scalar(query.where(User.id == user_id))
        if user is not None:
            return user
    except ValueError:
        pass
    if claims.email:
        return db.scalar(query.where(User.email == normalize_email(claims.email)))
    return None


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User:
    """Authenticate an incoming Bearer JWT and return the active User record."""
    client_ip = request.client.host if request.client else None

    if credentials is None or credentials.scheme.lower() != "bearer":
        record_security_event(
            None,
            user_id=None,
            action="auth_missing_credentials",
            outcome="denied",
            detail=f"Missing Bearer token on {request.method} {request.url.path}.",
            ip_address=client_ip,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        claims = get_identity_adapter(settings).verify_access_token(credentials.credentials)
    except (TokenValidationError, ValueError) as exc:
        record_security_event(
            None,
            user_id=None,
            action="auth_invalid_token",
            outcome="denied",
            detail=f"Rejected Bearer JWT on {request.method} {request.url.path}.",
            ip_address=client_ip,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user = _resolve_user_from_claims(db, claims, with_quota=True)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated user no longer exists.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if user.account_status != "active":
        record_security_event(
            db,
            user_id=user.id,
            action="auth_inactive_account",
            outcome="denied",
            detail="Inactive account attempted protected API access.",
            ip_address=client_ip,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )

    return user


def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User | None:
    """Resolve an optional Bearer JWT for recipient-restricted public endpoints."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        return None
    try:
        claims = get_identity_adapter(settings).verify_access_token(credentials.credentials)
    except (TokenValidationError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user = _resolve_user_from_claims(db, claims, with_quota=False)
    if user is None or user.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated account is unavailable.",
        )
    return user


def get_storage_adapter(settings: Settings = Depends(get_settings)) -> StorageAdapter:
    """Provide the configured object storage adapter ('minio' locally, 'aws_s3' on AWS)."""
    return get_storage_adapter_for_settings(settings)
