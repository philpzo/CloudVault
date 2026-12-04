"""Pydantic schemas for folder hierarchy creation, navigation, moving, and deletion."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.files import BreadcrumbItem, FileRecordResponse


class CreateFolderRequest(BaseModel):
    """Request payload to create a folder at root or inside a parent folder."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=1, max_length=120)
    parent_id: uuid.UUID | None = None


class UpdateFolderRequest(BaseModel):
    """Request payload to rename or move a folder."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=120)
    parent_id: uuid.UUID | None = None


class FolderSummaryResponse(BaseModel):
    """Serialized folder summary with child counts."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    parent_id: uuid.UUID | None = None
    name: str
    subfolder_count: int = 0
    file_count: int = 0
    created_at: datetime
    updated_at: datetime


class FolderListResponse(BaseModel):
    """List of folders belonging to the authenticated user."""

    items: list[FolderSummaryResponse]
    total: int


class FolderDetailResponse(BaseModel):
    """Folder detail including breadcrumbs, child folders, and files."""

    folder: FolderSummaryResponse
    breadcrumbs: list[BreadcrumbItem]
    subfolders: list[FolderSummaryResponse]
    files: list[FileRecordResponse]


class DeleteFolderResponse(BaseModel):
    """Confirmation of empty folder deletion."""

    id: uuid.UUID
    message: str
