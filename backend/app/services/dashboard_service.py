"""Database-backed dashboard analytics and paginated activity audit queries."""

import math
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session

from app.models.activity_log import ActivityLog
from app.models.file_record import FileRecord
from app.models.folder import Folder
from app.models.share import Share
from app.models.storage_quota import StorageQuota
from app.models.user import User
from app.schemas.dashboard import (
    DashboardStorageResponse,
    DashboardSummaryResponse,
    PaginatedActivityResponse,
    StorageCategoryBreakdown,
)
from app.schemas.files import ActivityLogResponse, FileRecordResponse
from app.services.file_service import to_file_response
from app.services.permission_service import verify_active_actor


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _compute_user_storage_stats(
    db: Session, *, user_id: uuid.UUID
) -> tuple[int, int, int, list[StorageCategoryBreakdown]]:
    quota = db.scalar(select(StorageQuota).where(StorageQuota.user_id == user_id))
    max_bytes = int(quota.max_storage_bytes) if quota is not None else 0

    rows = db.execute(
        select(
            FileRecord.category,
            func.count(FileRecord.id),
            func.coalesce(
                func.sum(
                    func.coalesce(FileRecord.actual_size_bytes, FileRecord.declared_size_bytes)
                ),
                0,
            ),
        )
        .where(FileRecord.owner_id == user_id, FileRecord.status == "active")
        .group_by(FileRecord.category)
    ).all()

    breakdown_map: dict[str, StorageCategoryBreakdown] = {
        cat: StorageCategoryBreakdown(category=cat, file_count=0, total_bytes=0)
        for cat in ("documents", "images", "archives", "code")
    }

    used_bytes = 0
    for category, count, total in rows:
        cat_name = str(category or "documents")
        cat_bytes = int(total or 0)
        used_bytes += cat_bytes
        breakdown_map[cat_name] = StorageCategoryBreakdown(
            category=cat_name,
            file_count=int(count or 0),
            total_bytes=cat_bytes,
        )

    available_bytes = max(0, max_bytes - used_bytes)
    return used_bytes, max_bytes, available_bytes, list(breakdown_map.values())


def get_dashboard_storage(db: Session, *, actor: User) -> DashboardStorageResponse:
    """Return authoritative per-category storage analytics for actor."""
    verify_active_actor(actor)
    used_bytes, max_bytes, available_bytes, categories = _compute_user_storage_stats(
        db, user_id=actor.id
    )
    usage_percent = round((used_bytes / max_bytes) * 100, 2) if max_bytes > 0 else 0.0
    return DashboardStorageResponse(
        used_bytes=used_bytes,
        max_bytes=max_bytes,
        available_bytes=available_bytes,
        usage_percent=min(100.0, usage_percent),
        categories=categories,
    )


def get_dashboard_recent_files(
    db: Session, *, actor: User, limit: int = 8
) -> list[FileRecordResponse]:
    """Return latest active files owned by actor."""
    verify_active_actor(actor)
    records = list(
        db.scalars(
            select(FileRecord)
            .where(FileRecord.owner_id == actor.id, FileRecord.status == "active")
            .order_by(desc(FileRecord.completed_at), desc(FileRecord.created_at))
            .limit(limit)
        )
    )
    return [to_file_response(r) for r in records]


def get_dashboard_summary(db: Session, *, actor: User) -> DashboardSummaryResponse:
    """Calculate live workspace summary strictly from actor's own DB records."""
    verify_active_actor(actor)
    now = _utc_now()
    seven_days_ago = now - timedelta(days=7)

    total_files = (
        db.scalar(
            select(func.count(FileRecord.id)).where(
                FileRecord.owner_id == actor.id,
                FileRecord.status == "active",
            )
        )
        or 0
    )
    total_folders = (
        db.scalar(select(func.count(Folder.id)).where(Folder.owner_id == actor.id))
        or 0
    )

    used_bytes, max_bytes, available_bytes, _ = _compute_user_storage_stats(
        db, user_id=actor.id
    )

    active_shares = (
        db.scalar(
            select(func.count(Share.id)).where(
                Share.owner_id == actor.id,
                Share.revoked_at.is_(None),
                Share.expires_at > now,
            )
        )
        or 0
    )
    expired_shares = (
        db.scalar(
            select(func.count(Share.id)).where(
                Share.owner_id == actor.id,
                Share.revoked_at.is_(None),
                Share.expires_at <= now,
            )
        )
        or 0
    )
    revoked_shares = (
        db.scalar(
            select(func.count(Share.id)).where(
                Share.owner_id == actor.id,
                Share.revoked_at.is_not(None),
            )
        )
        or 0
    )

    recent_uploads = (
        db.scalar(
            select(func.count(ActivityLog.id)).where(
                ActivityLog.user_id == actor.id,
                ActivityLog.action == "file_uploaded",
                ActivityLog.created_at >= seven_days_ago,
            )
        )
        or 0
    )
    recent_downloads = (
        db.scalar(
            select(func.count(ActivityLog.id)).where(
                ActivityLog.user_id == actor.id,
                ActivityLog.action.in_(["file_download_url_issued", "share_downloaded"]),
                ActivityLog.created_at >= seven_days_ago,
            )
        )
        or 0
    )
    security_alerts = (
        db.scalar(
            select(func.count(ActivityLog.id)).where(
                ActivityLog.user_id == actor.id,
                ActivityLog.outcome.in_(["denied", "warning"]),
                ActivityLog.created_at >= seven_days_ago,
            )
        )
        or 0
    )

    recent_logs = list(
        db.scalars(
            select(ActivityLog)
            .where(ActivityLog.user_id == actor.id)
            .order_by(desc(ActivityLog.created_at))
            .limit(8)
        )
    )

    return DashboardSummaryResponse(
        total_files=int(total_files),
        total_folders=int(total_folders),
        storage_used_bytes=used_bytes,
        storage_max_bytes=max_bytes,
        storage_available_bytes=available_bytes,
        active_shares=int(active_shares),
        expired_shares=int(expired_shares),
        revoked_shares=int(revoked_shares),
        recent_uploads_count=int(recent_uploads),
        recent_downloads_count=int(recent_downloads),
        security_alerts_count=int(security_alerts),
        recent_activity=[ActivityLogResponse.model_validate(item) for item in recent_logs],
    )


def list_paginated_activity(
    db: Session,
    *,
    actor: User,
    page: int = 1,
    page_size: int = 25,
    category: str | None = None,
    outcome: str | None = None,
    action: str | None = None,
    search: str | None = None,
) -> PaginatedActivityResponse:
    """Query ActivityLog audit records strictly belonging to actor."""
    verify_active_actor(actor)
    conditions = [ActivityLog.user_id == actor.id]

    if category and category.strip().lower() != "all":
        conditions.append(ActivityLog.category == category.strip().lower())
    if outcome and outcome.strip().lower() != "all":
        conditions.append(ActivityLog.outcome == outcome.strip().lower())
    if action and action.strip():
        conditions.append(ActivityLog.action == action.strip())
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        conditions.append(
            or_(
                ActivityLog.detail.ilike(pattern),
                ActivityLog.action.ilike(pattern),
            )
        )

    total = db.scalar(select(func.count(ActivityLog.id)).where(*conditions)) or 0
    offset = (page - 1) * page_size
    rows = list(
        db.scalars(
            select(ActivityLog)
            .where(*conditions)
            .order_by(desc(ActivityLog.created_at))
            .offset(offset)
            .limit(page_size)
        )
    )
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1

    return PaginatedActivityResponse(
        items=[ActivityLogResponse.model_validate(r) for r in rows],
        total=int(total),
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )
