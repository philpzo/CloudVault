"""Pydantic schemas for controlled file sharing, revocation, and public access."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.security import normalize_email


class CreateShareRequest(BaseModel):
    """Request payload to create an expiring, optionally recipient-restricted share link."""

    model_config = ConfigDict(extra="forbid")

    file_id: uuid.UUID
    expires_in_minutes: int = Field(default=1440, ge=1, le=43200)  # 1 min to 30 days
    recipient_email: EmailStr | None = None

    @field_validator("recipient_email", mode="before")
    @classmethod
    def clean_recipient_email(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            return normalize_email(stripped) if stripped else None
        return value


class ShareResponse(BaseModel):
    """Serialized share metadata (never exposes raw share token or hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    file_id: uuid.UUID
    filename: str
    mime_type: str
    size_bytes: int
    file_status: str
    token_prefix: str
    recipient_email: str | None = None
    access_count: int
    last_accessed_at: datetime | None = None
    created_at: datetime
    expires_at: datetime
    revoked_at: datetime | None = None
    status: str


class CreateShareResponse(BaseModel):
    """Returned once upon share creation with the one-time share token."""

    share: ShareResponse
    share_token: str
    share_path: str


class ShareListResponse(BaseModel):
    """List of shares owned by the authenticated user."""

    items: list[ShareResponse]
    total: int


class RevokeShareResponse(BaseModel):
    """Confirmation of immediate share link revocation."""

    id: uuid.UUID
    status: str
    revoked_at: datetime
    message: str


class PublicShareInfoResponse(BaseModel):
    """Safe metadata exposed for a validated public share link."""

    share_id: uuid.UUID
    filename: str
    mime_type: str
    size_bytes: int
    expires_at: datetime
    recipient_restricted: bool
    access_count: int
