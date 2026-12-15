"""Asynchronous file inspection, thumbnailing, quarantine, and maintenance services."""

from collections.abc import Callable, Iterable
from datetime import datetime, timezone
import hashlib
import io
import uuid

from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.adapters.storage import StorageAdapter, StorageAdapterError
from app.core.config import Settings
from app.core.file_validation import verify_magic_bytes
from app.models.activity_log import ActivityLog
from app.models.file_record import FileRecord
from app.models.share import Share
from app.models.storage_quota import StorageQuota
from app.services.file_service import (
    _recalculate_active_usage_bytes,
    cleanup_expired_pending_uploads,
    reconcile_user_storage_consistency,
)
from app.services.malware_service import MalwareScanResult, scan_stream_for_malware
from app.services.security_log_service import record_security_event

IMAGE_THUMBNAIL_MIME_TYPES = {"image/png", "image/jpeg", "image/webp"}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _generate_image_thumbnail(
    raw_bytes: bytes, *, max_size: int
) -> tuple[bytes, int, int, bytes]:
    """Return (PNG thumbnail bytes <= max_size, width, height, normalized JPEG <= 1280px preview)."""
    with Image.open(io.BytesIO(raw_bytes)) as img:
        normalized = ImageOps.exif_transpose(img)
        width, height = normalized.size
        thumb = normalized.copy()
        if thumb.mode not in ("RGB", "RGBA"):
            thumb = thumb.convert("RGBA")
        thumb.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        thumb.save(out, format="PNG", optimize=True)

        preview_img = normalized.convert("RGB")
        if max(preview_img.size) > 1280:
            preview_img.thumbnail((1280, 1280), Image.Resampling.BILINEAR)
        prev_out = io.BytesIO()
        preview_img.save(prev_out, format="JPEG", quality=84)
        return out.getvalue(), int(width), int(height), prev_out.getvalue()


def inspect_and_process_file(
    db: Session,
    *,
    storage: StorageAdapter,
    file_id: uuid.UUID,
    settings: Settings,
    scanner: Callable[[Iterable[bytes]], MalwareScanResult] | None = None,
    task_id: str | None = None,
    force: bool = False,
) -> dict[str, object]:
    """Inspect uploaded object metadata/type/size, run malware scan, and create thumbnail."""
    record = db.scalar(select(FileRecord).where(FileRecord.id == file_id))
    if record is None or record.status in ("deleted", "failed", "quarantined"):
        return {
            "file_id": str(file_id),
            "status": "skipped",
            "reason": "record_missing_or_inactive",
        }

    if (
        not force
        and record.processing_status == "completed"
        and record.processed_at is not None
    ):
        return {
            "file_id": str(file_id),
            "status": "skipped",
            "reason": "already_processed",
            "scan_status": record.scan_status,
        }

    now = _utc_now()
    record.processing_attempts = (record.processing_attempts or 0) + 1
    record.last_task_id = task_id
    record.processing_status = "processing"
    record.processing_error = None
    db.commit()

    meta = storage.get_object_metadata(record.object_key)
    if meta is None:
        raise StorageAdapterError(
            f"Object '{record.object_key}' temporarily absent from storage."
        )

    if (
        meta.size_bytes <= 0
        or meta.size_bytes > settings.MAX_UPLOAD_SIZE_BYTES
        or meta.size_bytes != record.declared_size_bytes
    ):
        storage.delete_object(record.object_key)
        record.status = "failed"
        record.processing_status = "failed"
        record.processing_error = "Asynchronous size check failed against declared size."
        record.failure_reason = record.processing_error[:255]
        db.flush()
        quota = db.scalar(select(StorageQuota).where(StorageQuota.user_id == record.owner_id))
        if quota is not None:
            quota.used_storage_bytes = _recalculate_active_usage_bytes(db, record.owner_id)
        record_security_event(
            db,
            user_id=record.owner_id,
            file_id=record.id,
            category="security",
            action="file_processing_size_mismatch",
            outcome="denied",
            detail=f"Rejected '{record.original_filename}' during async size inspection.",
        )
        return {
            "file_id": str(record.id),
            "status": "failed",
            "reason": "size_mismatch",
        }

    sha256 = hashlib.sha256()
    prefix = bytearray()
    for chunk in storage.iter_object_chunks(record.object_key):
        if len(prefix) < 32:
            needed = 32 - len(prefix)
            prefix.extend(chunk[:needed])
        sha256.update(chunk)

    if not verify_magic_bytes(record.extension, bytes(prefix)):
        storage.delete_object(record.object_key)
        record.status = "failed"
        record.processing_status = "failed"
        record.processing_error = "Asynchronous signature verification failed."
        record.failure_reason = record.processing_error[:255]
        db.flush()
        quota = db.scalar(select(StorageQuota).where(StorageQuota.user_id == record.owner_id))
        if quota is not None:
            quota.used_storage_bytes = _recalculate_active_usage_bytes(db, record.owner_id)
        record_security_event(
            db,
            user_id=record.owner_id,
            file_id=record.id,
            category="security",
            action="file_processing_type_mismatch",
            outcome="denied",
            detail=f"Rejected '{record.original_filename}' due to signature mismatch.",
        )
        return {
            "file_id": str(record.id),
            "status": "failed",
            "reason": "type_mismatch",
        }

    record.actual_size_bytes = meta.size_bytes
    record.etag = meta.etag
    record.sha256_checksum = sha256.hexdigest()

    # Malware scanning gate before making file downloadable
    record.scan_status = "scanning"
    db.flush()

    scan_chunks = storage.iter_object_chunks(record.object_key)
    scan_res = (
        scanner(scan_chunks)
        if scanner is not None
        else scan_stream_for_malware(scan_chunks, settings=settings)
    )
    record.scanned_at = _utc_now()

    if scan_res.status == "infected":
        record.status = "quarantined"
        record.scan_status = "infected"
        record.processing_status = "completed"
        record.processed_at = _utc_now()
        reason = f"Quarantined by {scan_res.scanner}: {scan_res.signature or 'Malware'}"
        record.processing_error = reason[:500]
        record.failure_reason = reason[:255]
        if record.thumbnail_object_key:
            storage.delete_object(record.thumbnail_object_key)
            record.thumbnail_object_key = None
        if record.preview_object_key:
            storage.delete_object(record.preview_object_key)
            record.preview_object_key = None
        db.flush()

        quota = db.scalar(select(StorageQuota).where(StorageQuota.user_id == record.owner_id))
        if quota is not None:
            quota.used_storage_bytes = _recalculate_active_usage_bytes(db, record.owner_id)

        record_security_event(
            db,
            user_id=record.owner_id,
            file_id=record.id,
            category="security",
            action="malware_detected_quarantined",
            outcome="denied",
            detail=f"Quarantined '{record.original_filename}': {scan_res.detail}",
        )
        return {
            "file_id": str(record.id),
            "status": "quarantined",
            "scan_status": "infected",
            "signature": scan_res.signature,
        }

    record.scan_status = scan_res.status

    # Optional image thumbnail generation & dimensions extraction
    if record.mime_type in IMAGE_THUMBNAIL_MIME_TYPES and record.status == "active":
        raw_image = b"".join(storage.iter_object_chunks(record.object_key))
        try:
            thumb_bytes, width, height, preview_bytes = _generate_image_thumbnail(
                raw_image,
                max_size=settings.THUMBNAIL_MAX_SIZE,
            )
            thumb_key = f"thumbnails/{record.owner_id}/{record.id}.png"
            storage.put_object(thumb_key, thumb_bytes, content_type="image/png")
            preview_key = f"previews/{record.owner_id}/{record.id}.jpg"
            storage.put_object(preview_key, preview_bytes, content_type="image/jpeg")
            record.thumbnail_object_key = thumb_key
            record.preview_object_key = preview_key
            record.image_width = width
            record.image_height = height
        except (UnidentifiedImageError, OSError) as exc:
            # Keep valid upload active while surfacing thumbnail decode warning
            record.processing_error = f"Thumbnail generation skipped: {exc}"[:500]

    if scan_res.status in ("failed", "unavailable") and not record.processing_error:
        record.processing_error = scan_res.detail[:500]

    record.processing_status = "completed"
    record.processed_at = _utc_now()

    record_security_event(
        db,
        user_id=record.owner_id,
        file_id=record.id,
        category="upload",
        action="file_processed",
        outcome="warning" if scan_res.status in ("failed", "unavailable") else "success",
        detail=(
            f"Processed '{record.original_filename}' (sha256={record.sha256_checksum[:12]}..., "
            f"scan={record.scan_status})."
        ),
    )
    return {
        "file_id": str(record.id),
        "status": "completed",
        "scan_status": record.scan_status,
        "thumbnail_generated": record.thumbnail_object_key is not None,
    }


def cleanup_expired_shares_batch(db: Session) -> dict[str, int]:
    """Idempotently mark expired active share links as 'expired'."""
    now = _utc_now()
    result = db.execute(
        update(Share)
        .where(
            Share.status == "active",
            Share.revoked_at.is_(None),
            Share.expires_at <= now,
        )
        .values(status="expired")
    )
    db.commit()
    return {"expired_marked": int(result.rowcount or 0)}


def cleanup_all_incomplete_uploads(db: Session, storage: StorageAdapter) -> dict[str, int]:
    """Clean expired pending uploads across all users with stale pending files."""
    now = _utc_now()
    owner_ids = list(
        db.scalars(
            select(FileRecord.owner_id)
            .where(FileRecord.status == "pending", FileRecord.upload_expires_at <= now)
            .distinct()
        )
    )
    cleaned = 0
    for owner_id in owner_ids:
        cleaned += cleanup_expired_pending_uploads(db=db, storage=storage, user_id=owner_id)
    return {"users_checked": len(owner_ids), "cleaned_pending": cleaned}


def reconcile_all_users_storage(
    db: Session, storage: StorageAdapter, *, target_user_id: uuid.UUID | None = None
) -> dict[str, int]:
    """Run idempotent storage reconciliation for one user or all quota owners."""
    if target_user_id is not None:
        res = reconcile_user_storage_consistency(
            db=db, storage=storage, user_id=target_user_id
        )
        return {
            "users_reconciled": 1,
            "cleaned_pending": res.cleaned_pending,
            "missing_objects_marked": res.missing_objects_marked,
            "total_used_bytes": res.recalculated_used_bytes,
        }

    user_ids = list(db.scalars(select(StorageQuota.user_id)))
    cleaned_pending = 0
    missing_objects = 0
    total_bytes = 0
    for uid in user_ids:
        res = reconcile_user_storage_consistency(db=db, storage=storage, user_id=uid)
        cleaned_pending += res.cleaned_pending
        missing_objects += res.missing_objects_marked
        total_bytes += res.recalculated_used_bytes
    return {
        "users_reconciled": len(user_ids),
        "cleaned_pending": cleaned_pending,
        "missing_objects_marked": missing_objects,
        "total_used_bytes": total_bytes,
    }


def mark_file_processing_failed(
    db: Session,
    *,
    file_id: uuid.UUID,
    error_message: str,
    task_id: str | None = None,
) -> None:
    """Persist terminal failure state and audit entry after retries exhaust."""
    record = db.scalar(select(FileRecord).where(FileRecord.id == file_id))
    if record is None:
        return
    record.processing_status = "failed"
    if record.scan_status in ("pending", "scanning"):
        record.scan_status = "failed"
    record.processing_error = error_message[:500]
    if task_id:
        record.last_task_id = task_id
    db.add(
        ActivityLog(
            user_id=record.owner_id,
            file_id=record.id,
            category="upload",
            action="file_processing_failed",
            outcome="warning",
            detail=f"Background processing failed for '{record.original_filename}': {error_message}"[:500],
        )
    )
    db.commit()
