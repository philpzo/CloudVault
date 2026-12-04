"""Dashboard analytics and audit activity endpoints."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.dashboard import (
    DashboardStorageResponse,
    DashboardSummaryResponse,
    PaginatedActivityResponse,
    RecentFilesResponse,
)
from app.services.dashboard_service import (
    get_dashboard_recent_files,
    get_dashboard_storage,
    get_dashboard_summary,
    list_paginated_activity,
)

dashboard_router = APIRouter(prefix="/dashboard", tags=["Dashboard"])
activity_router = APIRouter(prefix="/activity", tags=["Audit Activity"])


@dashboard_router.get(
    "/summary",
    response_model=DashboardSummaryResponse,
    summary="Get aggregated user dashboard metrics from database records",
)
async def dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardSummaryResponse:
    """Return file/folder counts, storage totals, share counts, and recent activity."""
    return get_dashboard_summary(db, actor=current_user)


@dashboard_router.get(
    "/recent-files",
    response_model=RecentFilesResponse,
    summary="Get recent active files for the authenticated user",
)
async def dashboard_recent_files(
    limit: int = Query(default=8, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RecentFilesResponse:
    """Return newest completed files owned by the authenticated user."""
    items = get_dashboard_recent_files(db, actor=current_user, limit=limit)
    return RecentFilesResponse(items=items)


@dashboard_router.get(
    "/storage",
    response_model=DashboardStorageResponse,
    summary="Get authoritative storage utilization and category breakdown",
)
async def dashboard_storage(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardStorageResponse:
    """Return storage used, available, percentage, and per-category breakdown."""
    return get_dashboard_storage(db, actor=current_user)


@activity_router.get(
    "",
    response_model=PaginatedActivityResponse,
    summary="List paginated, filterable audit activity logs for the current user",
)
async def get_activity_logs(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    category: str | None = Query(default=None, max_length=32),
    outcome: str | None = Query(default=None, max_length=24),
    action: str | None = Query(default=None, max_length=64),
    search: str | None = Query(default=None, max_length=120),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedActivityResponse:
    """Return user-scoped audit log entries with category, outcome, and search filters."""
    return list_paginated_activity(
        db,
        actor=current_user,
        page=page,
        page_size=page_size,
        category=category,
        outcome=outcome,
        action=action,
        search=search,
    )
