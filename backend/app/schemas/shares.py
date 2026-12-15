"""Pydantic schemas for controlled file sharing, revocation, and public access."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.core.security import normalize_email
from app.schemas.files import FileRecordResponse
from app.schemas.folders import FolderSummaryResponse


class CreateShareRequest(BaseModel):
    """Request payload to create an expiring share link for a file or folder."""

    model_config = ConfigDict(extra="forbid")

    file_id: uuid.UUID | None = None
    folder_id: uuid.UUID | None = None
    expires_in_minutes: int = Field(default=1440, ge=1, le=43200)  # 1 min to 30 days
    recipient_email: EmailStr | None = None
    permission_mode: Literal["view_and_download", "view_only"] | None = None
    view_duration_minutes: int | None = Field(default=None, ge=1, le=1440)
    allow_download: bool | None = None

    @field_validator("recipient_email", mode="before")
    @classmethod
    def clean_recipient_email(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            return normalize_email(stripped) if stripped else None
        return value

    @model_validator(mode="after")
    def validate_target_and_mode(self) -> "CreateShareRequest":
        if (self.file_id is None and self.folder_id is None) or (
            self.file_id is not None and self.folder_id is not None
        ):
            raise ValueError("Provide either file_id or folder_id, not both.")
        if self.permission_mode is None:
            self.permission_mode = (
                "view_only" if self.allow_download is False else "view_and_download"
            )
        if self.allow_download is None:
            self.allow_download = self.permission_mode == "view_and_download"
        elif self.permission_mode == "view_only":
            self.allow_download = False
        return self


class ShareResponse(BaseModel):
    """Serialized share metadata (never exposes raw share token or hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    file_id: uuid.UUID | None = None
    folder_id: uuid.UUID | None = None
    resource_type: str = "file"
    resource_name: str
    filename: str
    mime_type: str
    size_bytes: int
    file_status: str
    token_prefix: str
    recipient_email: str | None = None
    recipient_user_id: uuid.UUID | None = None
    permission_mode: str = "view_and_download"
    view_duration_minutes: int | None = None
    invitation_status: str = "active"
    allow_download: bool = True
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
    file_id: uuid.UUID | None = None
    folder_id: uuid.UUID | None = None
    resource_type: str = "file"
    filename: str
    mime_type: str
    size_bytes: int
    permission_mode: str = "view_and_download"
    allow_download: bool = True
    requires_authentication: bool = False
    invitation_status: str = "active"
    owner_name: str | None = None
    owner_email: str | None = None
    expires_at: datetime
    view_duration_minutes: int | None = None
    first_opened_at: datetime | None = None
    view_expires_at: datetime | None = None
    viewer_session_expired: bool = False
    status: str = "active"
    recipient_restricted: bool
    access_count: int


class SharedWithMeItemResponse(BaseModel):
    """Incoming file or folder share or pending invitation visible to a recipient."""

    share_id: uuid.UUID
    resource_type: str
    file_id: uuid.UUID | None = None
    folder_id: uuid.UUID | None = None
    resource_name: str
    mime_type: str
    size_bytes: int
    owner_id: uuid.UUID
    owner_name: str
    owner_email: str
    permission_mode: str
    allow_download: bool
    invitation_status: str
    status: str
    expires_at: datetime
    view_duration_minutes: int | None = None
    first_opened_at: datetime | None = None
    view_expires_at: datetime | None = None
    viewer_session_expired: bool = False
    created_at: datetime


class SharedWithMeListResponse(BaseModel):
    """Recipient-facing list of active shares and pending-verification invitations."""

    items: list[SharedWithMeItemResponse]
    pending_invitations: list[SharedWithMeItemResponse]
    total: int
    pending_total: int


class OpenShareSessionResponse(BaseModel):
    """Per-recipient viewing session state returned when opening a share."""

    share_id: uuid.UUID
    permission_mode: str
    allow_download: bool
    first_opened_at: datetime | None = None
    view_expires_at: datetime | None = None
    remaining_seconds: int | None = None
    share_expires_at: datetime
    viewer_label: str


class SharedBreadcrumbItem(BaseModel):
    """Breadcrumb node scoped inside a shared folder."""

    id: uuid.UUID
    name: str


class SharedFolderContentsResponse(BaseModel):
    """Authorized directory listing scoped strictly inside a shared folder."""

    share_id: uuid.UUID
    root_folder_id: uuid.UUID
    current_folder_id: uuid.UUID
    current_folder_name: str
    permission_mode: str
    allow_download: bool
    first_opened_at: datetime | None = None
    view_expires_at: datetime | None = None
    remaining_seconds: int | None = None
    breadcrumbs: list[SharedBreadcrumbItem]
    subfolders: list[FolderSummaryResponse]
    files: list[FileRecordResponse]


class PreviewContentResponse(BaseModel):
    """Safe protected viewer payload (never exposes raw storage URLs)."""

    kind: str
    filename: str
    mime_type: str
    size_bytes: int
    permission_mode: str
    watermark_text: str
    supports_inline_stream: bool
    first_opened_at: datetime | None = None
    view_expires_at: datetime | None = None
    remaining_seconds: int | None = None
    text_content: str | None = None
    sections: list[dict] | None = None
    unsupported_reason: str | None = None
