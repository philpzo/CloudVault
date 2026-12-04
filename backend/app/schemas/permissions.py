"""Pydantic schemas for explicit zero-trust permissions and share authorization checks."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.permissions import PermissionAction


class GrantPermissionRequest(BaseModel):
    """Owner request to grant an explicit action on a file to another user."""

    model_config = ConfigDict(extra="forbid")

    grantee_email: EmailStr
    action: PermissionAction
    expires_at: datetime | None = None


class PermissionResponse(BaseModel):
    """Serialized resource permission record."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    owner_id: uuid.UUID
    grantee_user_id: uuid.UUID
    resource_type: str
    resource_id: uuid.UUID
    action: str
    is_active: bool
    expires_at: datetime | None = None
    created_at: datetime
    revoked_at: datetime | None = None


class PermissionListResponse(BaseModel):
    """List of permission grants for a resource."""

    items: list[PermissionResponse]


class ShareAuthorizeResponse(BaseModel):
    """Zero-trust share authorization evaluation result."""

    file_id: uuid.UUID
    action: str
    authorized: bool
    message: str
