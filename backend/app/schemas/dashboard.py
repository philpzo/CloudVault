"""Pydantic schemas for dashboard analytics and paginated audit activity."""

from pydantic import BaseModel

from app.schemas.files import ActivityLogResponse, FileRecordResponse


class StorageCategoryBreakdown(BaseModel):
    """Per-category object count and byte usage."""

    category: str
    file_count: int
    total_bytes: int


class DashboardStorageResponse(BaseModel):
    """Authoritative storage utilization summary for the authenticated user."""

    used_bytes: int
    max_bytes: int
    available_bytes: int
    usage_percent: float
    categories: list[StorageCategoryBreakdown]


class DashboardSummaryResponse(BaseModel):
    """Aggregated workspace metrics calculated from PostgreSQL records."""

    total_files: int
    total_folders: int
    storage_used_bytes: int
    storage_max_bytes: int
    storage_available_bytes: int
    active_shares: int
    expired_shares: int
    revoked_shares: int
    recent_uploads_count: int
    recent_downloads_count: int
    security_alerts_count: int
    recent_activity: list[ActivityLogResponse]


class PaginatedActivityResponse(BaseModel):
    """Paginated, filterable user activity audit log response."""

    items: list[ActivityLogResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class RecentFilesResponse(BaseModel):
    """Recent active files belonging to the authenticated user."""

    items: list[FileRecordResponse]
