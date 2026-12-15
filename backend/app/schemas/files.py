"""Pydantic schemas for presigned upload, file management, downloads, and activities."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class BreadcrumbItem(BaseModel):
    """Ancestor folder node for breadcrumb navigation."""

    id: uuid.UUID
    name: str


class UploadUrlRequest(BaseModel):
    """Request payload to initiate a presigned direct-to-MinIO upload."""

    model_config = ConfigDict(extra="forbid")

    filename: str = Field(..., min_length=1, max_length=255)
    content_type: str = Field(..., min_length=1, max_length=128)
    size_bytes: int = Field(..., gt=0)
    folder_id: uuid.UUID | None = None


class UploadUrlResponse(BaseModel):
    """Presigned upload instructions returned to authenticated clients."""

    file_id: uuid.UUID
    object_key: str
    upload_url: str
    method: str = "PUT"
    required_headers: dict[str, str]
    expires_in: int


class CompleteUploadRequest(BaseModel):
    """Request payload confirming browser upload to MinIO completed."""

    model_config = ConfigDict(extra="forbid")

    file_id: uuid.UUID


class UpdateFileRequest(BaseModel):
    """Request payload to rename or move an active file."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=255)
    folder_id: uuid.UUID | None = None


class StarFileRequest(BaseModel):
    """Toggle star status on an owned file."""

    model_config = ConfigDict(extra="forbid")

    starred: bool = True


class FileRecordResponse(BaseModel):
    """Serialized active file metadata returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    folder_id: uuid.UUID | None = None
    original_filename: str
    sanitized_filename: str
    mime_type: str
    extension: str
    category: str
    size_bytes: int
    status: str
    processing_status: str = "queued"
    scan_status: str = "pending"
    processing_error: str | None = None
    processing_attempts: int = 0
    last_task_id: str | None = None
    processed_at: datetime | None = None
    scanned_at: datetime | None = None
    thumbnail_available: bool = False
    is_starred: bool = False
    trashed_at: datetime | None = None
    image_width: int | None = None
    image_height: int | None = None
    sha256_checksum: str | None = None
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None = None


class FileDetailResponse(FileRecordResponse):
    """Detailed file metadata including folder breadcrumbs and storage check."""

    object_key: str
    etag: str | None = None
    breadcrumbs: list[BreadcrumbItem]
    storage_exists: bool


class FileListResponse(BaseModel):
    """Paginated active files belonging to the authenticated user."""

    items: list[FileRecordResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class DownloadUrlResponse(BaseModel):
    """Short-lived signed download URL for an authenticated file owner."""

    file_id: uuid.UUID
    filename: str
    download_url: str
    expires_in: int


class DeleteFileResponse(BaseModel):
    """Confirmation of file deletion across database and object storage."""

    file_id: uuid.UUID
    status: str
    message: str


class ReconcileStorageResponse(BaseModel):
    """Summary of storage consistency reconciliation."""

    cleaned_pending: int
    missing_objects_marked: int
    recalculated_used_bytes: int


class AbortUploadResponse(BaseModel):
    """Confirmation of pending upload cancellation and cleanup."""

    file_id: uuid.UUID
    status: str
    message: str


class ActivityLogResponse(BaseModel):
    """Serialized user activity entry."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    file_id: uuid.UUID | None = None
    category: str
    action: str
    outcome: str = "success"
    detail: str
    ip_address: str | None = None
    request_id: str | None = None
    created_at: datetime


class ActivityListResponse(BaseModel):
    """User activity entries ordered newest first."""

    items: list[ActivityLogResponse]
