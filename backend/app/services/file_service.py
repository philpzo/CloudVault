"""File upload, management, download signing, deletion, and zero-trust enforcement."""

import math
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import HTTPException, status
from sqlalchemy import asc, desc, func, select, update
from sqlalchemy.orm import Session

from app.adapters.storage import StorageAdapter
from app.core.config import Settings
from app.core.file_validation import (
    ALLOWED_FILE_RULES,
    sanitize_filename,
    validate_mime_for_extension,
    verify_magic_bytes,
)
from app.core.permissions import PermissionAction
from app.models.activity_log import ActivityLog
from app.models.file_record import FileRecord
from app.models.storage_quota import StorageQuota
from app.models.user import User
from app.schemas.files import (
    DownloadUrlResponse,
    FileDetailResponse,
    FileListResponse,
    FileRecordResponse,
    ReconcileStorageResponse,
    UploadUrlResponse,
)
from app.services.folder_service import build_folder_breadcrumbs
from app.services.permission_service import (
    authorize_file_action,
    authorize_folder_action,
    verify_active_actor,
)
from app.services.security_log_service import record_security_event


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _derive_category(extension: str) -> str:
    rule = ALLOWED_FILE_RULES.get(extension.lower())
    return rule.category if rule else "documents"


def to_file_response(record: FileRecord) -> FileRecordResponse:
    """Serialize a FileRecord into API output."""
    size = record.actual_size_bytes if record.actual_size_bytes is not None else record.declared_size_bytes
    return FileRecordResponse(
        id=record.id,
        folder_id=record.folder_id,
        original_filename=record.original_filename,
        sanitized_filename=record.sanitized_filename,
        mime_type=record.mime_type,
        extension=record.extension,
        category=record.category or _derive_category(record.extension),
        size_bytes=size,
        status=record.status,
        processing_status=record.processing_status or "queued",
        scan_status=record.scan_status or "pending",
        processing_error=record.processing_error,
        processing_attempts=record.processing_attempts or 0,
        last_task_id=record.last_task_id,
        processed_at=record.processed_at,
        scanned_at=record.scanned_at,
        thumbnail_available=bool(record.thumbnail_object_key),
        is_starred=bool(getattr(record, "is_starred", False)),
        trashed_at=getattr(record, "trashed_at", None),
        image_width=record.image_width,
        image_height=record.image_height,
        sha256_checksum=record.sha256_checksum,
        created_at=record.created_at,
        updated_at=record.updated_at,
        completed_at=record.completed_at,
    )


def _recalculate_active_usage_bytes(db: Session, user_id: uuid.UUID) -> int:
    """Compute authoritative active storage usage directly from active FileRecord rows."""
    total = db.scalar(
        select(
            func.coalesce(
                func.sum(func.coalesce(FileRecord.actual_size_bytes, FileRecord.declared_size_bytes)),
                0,
            )
        ).where(FileRecord.owner_id == user_id, FileRecord.status.in_(("active", "trashed")))
    )
    return int(total or 0)


def _get_or_require_quota(db: Session, user_id: uuid.UUID) -> StorageQuota:
    quota = db.scalar(select(StorageQuota).where(StorageQuota.user_id == user_id))
    if quota is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="User storage quota record is missing.",
        )
    return quota


def initiate_upload(
    *,
    db: Session,
    storage: StorageAdapter,
    user: User,
    filename: str,
    content_type: str,
    size_bytes: int,
    folder_id: uuid.UUID | None,
    settings: Settings,
    ip_address: str | None = None,
) -> UploadUrlResponse:
    """Authorize upload, validate metadata and quota, and issue short-lived presigned URL."""
    verify_active_actor(user)
    if folder_id is not None:
        authorize_folder_action(
            db,
            actor=user,
            folder_id=folder_id,
            action=PermissionAction.UPLOAD,
            ip_address=ip_address,
        )

    try:
        original_clean, sanitized_name, ext = sanitize_filename(filename)
        canonical_mime = validate_mime_for_extension(ext, content_type)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    if size_bytes <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="File size must be greater than zero bytes.",
        )
    if size_bytes > settings.MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File size exceeds maximum permitted limit of {settings.MAX_UPLOAD_SIZE_BYTES} bytes.",
        )

    quota = _get_or_require_quota(db, user.id)
    if quota.used_storage_bytes + size_bytes > quota.max_storage_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Storage quota exceeded. Free up space before uploading.",
        )

    file_id = uuid.uuid4()
    object_key = f"users/{user.id}/{file_id}/{sanitized_name}"
    expires_at = _utc_now() + timedelta(seconds=settings.PRESIGNED_UPLOAD_EXPIRE_SECONDS)

    presigned = storage.generate_presigned_upload_url(
        object_key,
        content_type=canonical_mime,
        expires_in_seconds=settings.PRESIGNED_UPLOAD_EXPIRE_SECONDS,
    )

    record = FileRecord(
        id=file_id,
        owner_id=user.id,
        folder_id=folder_id,
        original_filename=original_clean,
        sanitized_filename=sanitized_name,
        object_key=object_key,
        mime_type=canonical_mime,
        extension=ext,
        category=_derive_category(ext),
        declared_size_bytes=size_bytes,
        status="pending",
        upload_expires_at=expires_at,
    )
    db.add(record)
    db.commit()

    return UploadUrlResponse(
        file_id=file_id,
        object_key=object_key,
        upload_url=presigned.upload_url,
        method=presigned.method,
        required_headers=presigned.required_headers,
        expires_in=presigned.expires_in_seconds,
    )


def _fail_pending_upload(
    *,
    db: Session,
    storage: StorageAdapter,
    record: FileRecord,
    reason: str,
    delete_remote_object: bool,
    activity_action: str | None = None,
    activity_category: str = "upload",
    ip_address: str | None = None,
) -> None:
    if delete_remote_object:
        storage.delete_object(record.object_key)
    record.status = "failed"
    record.failure_reason = reason[:255]
    if activity_action:
        record_security_event(
            db,
            user_id=record.owner_id,
            file_id=record.id,
            category=activity_category,
            action=activity_action,
            outcome="denied" if activity_category == "security" else "warning",
            detail=f"{record.original_filename}: {reason}"[:500],
            ip_address=ip_address,
            track_suspicious=activity_category == "security",
        )
    else:
        db.commit()


def complete_upload(
    *,
    db: Session,
    storage: StorageAdapter,
    user: User,
    file_id: uuid.UUID,
    settings: Settings,
    ip_address: str | None = None,
) -> FileRecordResponse:
    """Authorize completion, verify MinIO object, size, quota, and magic bytes."""
    record = authorize_file_action(
        db,
        actor=user,
        file_id=file_id,
        action=PermissionAction.UPLOAD,
        allowed_states=("pending",),
        ip_address=ip_address,
    )
    if record.owner_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the upload initiator can complete this upload.",
        )

    now = _utc_now()
    if _ensure_utc(record.upload_expires_at) <= now:
        _fail_pending_upload(
            db=db,
            storage=storage,
            record=record,
            reason="Presigned upload window expired.",
            delete_remote_object=True,
            activity_action="upload_expired",
            ip_address=ip_address,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Upload window expired before completion.",
        )

    meta = storage.get_object_metadata(record.object_key)
    if meta is None:
        _fail_pending_upload(
            db=db,
            storage=storage,
            record=record,
            reason="Uploaded object was not found in private storage.",
            delete_remote_object=False,
            activity_action="upload_missing_object",
            ip_address=ip_address,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file object was not found in storage.",
        )

    if meta.size_bytes <= 0 or meta.size_bytes > settings.MAX_UPLOAD_SIZE_BYTES:
        _fail_pending_upload(
            db=db,
            storage=storage,
            record=record,
            reason="Uploaded object size violates maximum allowed limit.",
            delete_remote_object=True,
            activity_action="upload_size_rejected",
            activity_category="security",
            ip_address=ip_address,
        )
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Uploaded file exceeds permitted size limits.",
        )

    if meta.size_bytes != record.declared_size_bytes:
        _fail_pending_upload(
            db=db,
            storage=storage,
            record=record,
            reason="Uploaded byte size does not match declared upload size.",
            delete_remote_object=True,
            activity_action="upload_size_mismatch",
            activity_category="security",
            ip_address=ip_address,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file size does not match declared size.",
        )

    quota = _get_or_require_quota(db, user.id)
    if quota.used_storage_bytes + meta.size_bytes > quota.max_storage_bytes:
        _fail_pending_upload(
            db=db,
            storage=storage,
            record=record,
            reason="Storage quota exceeded upon upload verification.",
            delete_remote_object=True,
            activity_action="upload_quota_rejected",
            ip_address=ip_address,
        )
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Storage quota exceeded. Upload rejected.",
        )

    prefix = storage.read_object_prefix(record.object_key, num_bytes=32)
    if not verify_magic_bytes(record.extension, prefix):
        _fail_pending_upload(
            db=db,
            storage=storage,
            record=record,
            reason="Object signature failed content verification.",
            delete_remote_object=True,
            activity_action="upload_signature_rejected",
            activity_category="security",
            ip_address=ip_address,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file content signature does not match declared type.",
        )

    updated_rows = db.execute(
        update(FileRecord)
        .where(FileRecord.id == record.id, FileRecord.status == "pending")
        .values(
            status="active",
            actual_size_bytes=meta.size_bytes,
            etag=meta.etag,
            completed_at=now,
        )
    ).rowcount
    if updated_rows != 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Upload has already been processed.",
        )

    recalculated_used = _recalculate_active_usage_bytes(db, user.id)
    if recalculated_used > quota.max_storage_bytes:
        db.rollback()
        _fail_pending_upload(
            db=db,
            storage=storage,
            record=record,
            reason="Storage quota exceeded under concurrent upload check.",
            delete_remote_object=True,
            activity_action="upload_quota_rejected",
            ip_address=ip_address,
        )
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Storage quota exceeded. Upload rejected.",
        )

    quota.used_storage_bytes = recalculated_used

    record_security_event(
        db,
        user_id=user.id,
        file_id=record.id,
        category="upload",
        action="file_uploaded",
        outcome="success",
        detail=f"Uploaded {record.original_filename} ({meta.size_bytes} bytes) to private vault.",
        ip_address=ip_address,
    )
    from app.workers.tasks import enqueue_file_processing

    enqueue_file_processing(db, record=record, settings=settings)
    return to_file_response(record)


def abort_pending_upload(
    *,
    db: Session,
    storage: StorageAdapter,
    user: User,
    file_id: uuid.UUID,
    ip_address: str | None = None,
) -> FileRecord:
    """Authorize and clean up a pending upload."""
    record = authorize_file_action(
        db,
        actor=user,
        file_id=file_id,
        action=PermissionAction.DELETE,
        allowed_states=("pending", "failed"),
        ip_address=ip_address,
    )

    if record.status == "pending":
        _fail_pending_upload(
            db=db,
            storage=storage,
            record=record,
            reason="Upload cancelled by user or failed during transfer.",
            delete_remote_object=True,
            activity_action="upload_aborted",
            ip_address=ip_address,
        )

    return record


def cleanup_expired_pending_uploads(
    *,
    db: Session,
    storage: StorageAdapter,
    user_id: uuid.UUID | None = None,
) -> int:
    """Clean up expired pending uploads and remove any orphaned MinIO objects."""
    now = _utc_now()
    stmt = select(FileRecord).where(
        FileRecord.status == "pending",
        FileRecord.upload_expires_at <= now,
    )
    if user_id is not None:
        stmt = stmt.where(FileRecord.owner_id == user_id)

    expired_records = list(db.scalars(stmt))
    for record in expired_records:
        storage.delete_object(record.object_key)
        record.status = "failed"
        record.failure_reason = "Expired pending upload cleaned up."

    if expired_records:
        db.commit()
    return len(expired_records)


def list_user_files(
    *,
    db: Session,
    actor: User,
    page: int = 1,
    page_size: int = 20,
    search: str | None = None,
    file_type: str | None = None,
    folder_id: uuid.UUID | None = None,
    root_only: bool = False,
    starred: bool | None = None,
    trashed: bool = False,
    sort_by: Literal["name", "size", "date"] = "date",
    sort_order: Literal["asc", "desc"] = "desc",
    ip_address: str | None = None,
) -> FileListResponse:
    """Query active, starred, or trashed files belonging to actor with zero-trust checks."""
    verify_active_actor(actor)
    conditions = [
        FileRecord.owner_id == actor.id,
        FileRecord.status == "trashed" if trashed else FileRecord.status.in_(("active", "quarantined")),
    ]
    if starred is True:
        conditions.append(FileRecord.is_starred.is_(True))

    if folder_id is not None:
        authorize_folder_action(
            db,
            actor=actor,
            folder_id=folder_id,
            action=PermissionAction.READ,
            ip_address=ip_address,
        )
        conditions.append(FileRecord.folder_id == folder_id)
    elif root_only:
        conditions.append(FileRecord.folder_id.is_(None))

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        conditions.append(FileRecord.original_filename.ilike(pattern))

    if file_type and file_type.strip().lower() != "all":
        ft = file_type.strip().lower()
        if ft in {"documents", "images", "archives", "code"}:
            conditions.append(FileRecord.category == ft)
        else:
            ext = ft if ft.startswith(".") else f".{ft}"
            conditions.append(FileRecord.extension == ext)

    total = db.scalar(select(func.count(FileRecord.id)).where(*conditions)) or 0

    sort_col_map = {
        "name": func.lower(FileRecord.original_filename),
        "size": func.coalesce(FileRecord.actual_size_bytes, FileRecord.declared_size_bytes),
        "date": FileRecord.created_at,
    }
    sort_col = sort_col_map[sort_by]
    order_expr = asc(sort_col) if sort_order == "asc" else desc(sort_col)

    offset = (page - 1) * page_size
    records = list(
        db.scalars(
            select(FileRecord)
            .where(*conditions)
            .order_by(order_expr, desc(FileRecord.created_at))
            .offset(offset)
            .limit(page_size)
        )
    )

    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    return FileListResponse(
        items=[to_file_response(r) for r in records],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def get_file_detail(
    *,
    db: Session,
    storage: StorageAdapter,
    actor: User,
    file_id: uuid.UUID,
    ip_address: str | None = None,
) -> FileDetailResponse:
    """Authorize read access and retrieve file metadata, breadcrumbs, and storage status."""
    record = authorize_file_action(
        db,
        actor=actor,
        file_id=file_id,
        action=PermissionAction.READ,
        allowed_states=("active", "quarantined"),
        ip_address=ip_address,
    )
    breadcrumbs = (
        build_folder_breadcrumbs(db, user_id=actor.id, folder_id=record.folder_id)
        if record.owner_id == actor.id
        else []
    )
    exists = storage.object_exists(record.object_key)
    record_security_event(
        db,
        user_id=actor.id,
        file_id=record.id,
        category="access",
        action="file_read",
        outcome="success",
        detail=f"Accessed metadata for '{record.original_filename}'.",
        ip_address=ip_address,
    )
    base = to_file_response(record)
    return FileDetailResponse(
        **base.model_dump(),
        object_key=record.object_key,
        etag=record.etag,
        breadcrumbs=breadcrumbs,
        storage_exists=exists,
    )


def generate_file_download_url(
    *,
    db: Session,
    storage: StorageAdapter,
    actor: User,
    file_id: uuid.UUID,
    settings: Settings,
    ip_address: str | None = None,
) -> DownloadUrlResponse:
    """Authorize download permission, confirm object presence, and sign short-lived URL."""
    record = authorize_file_action(
        db,
        actor=actor,
        file_id=file_id,
        action=PermissionAction.DOWNLOAD,
        allowed_states=("active", "quarantined"),
        ip_address=ip_address,
    )

    if record.status == "quarantined" or record.scan_status == "infected":
        record_security_event(
            db,
            user_id=actor.id,
            file_id=record.id,
            category="security",
            action="file_download_quarantined_denied",
            outcome="denied",
            detail=f"Blocked download of quarantined file '{record.original_filename}'.",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="File is quarantined due to a malware scan finding and cannot be downloaded.",
        )

    if record.scan_status in ("pending", "scanning"):
        record_security_event(
            db,
            user_id=actor.id,
            file_id=record.id,
            category="security",
            action="file_download_scan_pending_denied",
            outcome="denied",
            detail=f"Blocked download of '{record.original_filename}' while security scan is {record.scan_status}.",
            ip_address=ip_address,
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="File security scan is still pending. Downloads unlock once processing completes.",
        )

    if not storage.object_exists(record.object_key):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Stored object is missing in private storage. Run storage reconciliation.",
        )

    download_url = storage.generate_presigned_download_url(
        record.object_key,
        filename=record.original_filename,
        expires_in_seconds=settings.PRESIGNED_DOWNLOAD_EXPIRE_SECONDS,
    )

    record_security_event(
        db,
        user_id=actor.id,
        file_id=record.id,
        category="access",
        action="file_download_url_issued",
        outcome="success",
        detail=f"Issued presigned download URL for {record.original_filename}.",
        ip_address=ip_address,
    )

    return DownloadUrlResponse(
        file_id=record.id,
        filename=record.original_filename,
        download_url=download_url,
        expires_in=settings.PRESIGNED_DOWNLOAD_EXPIRE_SECONDS,
    )


def update_file_metadata(
    *,
    db: Session,
    actor: User,
    file_id: uuid.UUID,
    new_name: str | None,
    update_folder: bool,
    new_folder_id: uuid.UUID | None,
    ip_address: str | None = None,
) -> FileRecordResponse:
    """Authorize rename/move permissions and update active file metadata."""
    action = PermissionAction.MOVE if update_folder else PermissionAction.RENAME
    record = authorize_file_action(
        db,
        actor=actor,
        file_id=file_id,
        action=action,
        allowed_states=("active",),
        ip_address=ip_address,
    )

    if update_folder:
        if new_folder_id is not None:
            authorize_folder_action(
                db,
                actor=actor,
                folder_id=new_folder_id,
                action=PermissionAction.UPLOAD,
                ip_address=ip_address,
            )
        record.folder_id = new_folder_id

    if new_name is not None:
        if new_name is not None and not update_folder:
            pass
        else:
            # If both move and rename happen together, also verify RENAME permission explicitly.
            authorize_file_action(
                db,
                actor=actor,
                file_id=file_id,
                action=PermissionAction.RENAME,
                allowed_states=("active",),
                ip_address=ip_address,
            )
        candidate = new_name.strip()
        if not candidate:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Filename must not be empty.",
            )
        if "." not in candidate:
            candidate = f"{candidate}{record.extension}"
        try:
            original_clean, sanitized_name, ext = sanitize_filename(candidate)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc

        if ext != record.extension:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"File extension must remain '{record.extension}'.",
            )
        record.original_filename = original_clean
        record.sanitized_filename = sanitized_name

    event_action = (
        "file_moved"
        if update_folder and new_name is None
        else "file_renamed"
        if new_name is not None and not update_folder
        else "file_updated"
    )
    record_security_event(
        db,
        user_id=actor.id,
        file_id=record.id,
        category="access",
        action=event_action,
        outcome="success",
        detail=f"Updated '{record.original_filename}' ({event_action}).",
        ip_address=ip_address,
    )
    db.refresh(record)
    return to_file_response(record)


def delete_file(
    *,
    db: Session,
    storage: StorageAdapter,
    actor: User,
    file_id: uuid.UUID,
    ip_address: str | None = None,
) -> FileRecord:
    """Authorize deletion, delete object from MinIO first, mark deleted, and reclaim quota."""
    record = authorize_file_action(
        db,
        actor=actor,
        file_id=file_id,
        action=PermissionAction.DELETE,
        allowed_states=("active", "quarantined", "trashed"),
        ip_address=ip_address,
    )

    storage.delete_object(record.object_key)
    if record.thumbnail_object_key:
        storage.delete_object(record.thumbnail_object_key)
    if getattr(record, "preview_object_key", None):
        storage.delete_object(record.preview_object_key)

    reclaimed_bytes = record.actual_size_bytes or record.declared_size_bytes
    updated_rows = db.execute(
        update(FileRecord)
        .where(
            FileRecord.id == record.id,
            FileRecord.status.in_(("active", "quarantined", "trashed")),
        )
        .values(status="deleted")
    ).rowcount
    if updated_rows != 1:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File was not found.",
        )

    quota = _get_or_require_quota(db, record.owner_id)
    quota.used_storage_bytes = _recalculate_active_usage_bytes(db, record.owner_id)

    record_security_event(
        db,
        user_id=actor.id,
        file_id=record.id,
        category="upload",
        action="file_deleted",
        outcome="success",
        detail=f"Deleted {record.original_filename} ({reclaimed_bytes} bytes reclaimed).",
        ip_address=ip_address,
    )
    db.refresh(record)
    return record


def reconcile_user_storage_consistency(
    *,
    db: Session,
    storage: StorageAdapter,
    user_id: uuid.UUID,
) -> ReconcileStorageResponse:
    """Reconcile expired pending uploads, missing objects, and StorageQuota totals."""
    cleaned_pending = cleanup_expired_pending_uploads(
        db=db,
        storage=storage,
        user_id=user_id,
    )

    active_files = list(
        db.scalars(
            select(FileRecord).where(
                FileRecord.owner_id == user_id,
                FileRecord.status == "active",
            )
        )
    )

    missing_marked = 0
    recalculated_bytes = 0

    for record in active_files:
        if not storage.object_exists(record.object_key):
            record.status = "failed"
            record.failure_reason = "Reconciled: object missing from storage."
            missing_marked += 1
            db.add(
                ActivityLog(
                    user_id=user_id,
                    file_id=record.id,
                    category="security",
                    action="storage_reconciled_missing",
                    outcome="warning",
                    detail=f"Marked missing storage object '{record.original_filename}' inactive.",
                )
            )
        else:
            recalculated_bytes += record.actual_size_bytes or record.declared_size_bytes

    quota = _get_or_require_quota(db, user_id)
    quota.used_storage_bytes = recalculated_bytes
    db.commit()

    return ReconcileStorageResponse(
        cleaned_pending=cleaned_pending,
        missing_objects_marked=missing_marked,
        recalculated_used_bytes=recalculated_bytes,
    )


def list_user_activities(*, db: Session, user_id: uuid.UUID) -> list[ActivityLog]:
    """List recent audit activities for the specified user."""
    return list(
        db.scalars(
            select(ActivityLog)
            .where(ActivityLog.user_id == user_id)
            .order_by(desc(ActivityLog.created_at))
            .limit(100)
        )
    )


def reprocess_user_file(
    *,
    db: Session,
    actor: User,
    file_id: uuid.UUID,
    settings: Settings,
    ip_address: str | None = None,
) -> FileRecordResponse:
    """Re-enqueue background inspection and malware scanning for an owned file."""
    record = authorize_file_action(
        db,
        actor=actor,
        file_id=file_id,
        action=PermissionAction.UPLOAD,
        allowed_states=("active",),
        ip_address=ip_address,
    )
    if record.owner_id != actor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the file owner can trigger reprocessing.",
        )

    record.processing_status = "queued"
    record.scan_status = "pending"
    record.processing_error = None
    record_security_event(
        db,
        user_id=actor.id,
        file_id=record.id,
        category="upload",
        action="file_reprocess_requested",
        outcome="success",
        detail=f"Requested background reprocessing for '{record.original_filename}'.",
        ip_address=ip_address,
    )
    from app.workers.tasks import enqueue_file_processing

    enqueue_file_processing(db, record=record, settings=settings, force=True)
    return to_file_response(record)


def open_file_thumbnail_stream(
    *,
    db: Session,
    storage: StorageAdapter,
    actor: User,
    file_id: uuid.UUID,
    ip_address: str | None = None,
):
    """Authorize download/read capability and return private thumbnail stream for verified images."""
    record = authorize_file_action(
        db,
        actor=actor,
        file_id=file_id,
        action=PermissionAction.DOWNLOAD,
        allowed_states=("active", "quarantined"),
        ip_address=ip_address,
    )
    if record.status == "quarantined" or record.scan_status == "infected":
        record_security_event(
            db,
            user_id=actor.id,
            file_id=record.id,
            category="security",
            action="thumbnail_quarantined_denied",
            outcome="denied",
            detail=f"Blocked thumbnail preview of quarantined file '{record.original_filename}'.",
            ip_address=ip_address,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Thumbnail preview is blocked for quarantined files.",
        )
    if record.scan_status in ("pending", "scanning"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="File security scan is still pending. Previews unlock once scan completes.",
        )
    if not record.thumbnail_object_key:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Thumbnail is not available for this file.",
        )
    if not storage.object_exists(record.thumbnail_object_key):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Thumbnail object could not be found in private storage.",
        )
    return storage.iter_object_chunks(record.thumbnail_object_key)


def set_file_starred(
    *,
    db: Session,
    actor: User,
    file_id: uuid.UUID,
    starred: bool,
    ip_address: str | None = None,
) -> FileRecordResponse:
    """Toggle starred state on an owned active file."""
    record = authorize_file_action(
        db,
        actor=actor,
        file_id=file_id,
        action=PermissionAction.READ,
        allowed_states=("active",),
        ip_address=ip_address,
    )
    if record.owner_id != actor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the file owner can star or unstar this file.",
        )
    record.is_starred = starred
    db.commit()
    db.refresh(record)
    return to_file_response(record)


def trash_user_file(
    *,
    db: Session,
    actor: User,
    file_id: uuid.UUID,
    ip_address: str | None = None,
) -> FileRecordResponse:
    """Move an owned active file into Trash without deleting its storage object."""
    record = authorize_file_action(
        db,
        actor=actor,
        file_id=file_id,
        action=PermissionAction.DELETE,
        allowed_states=("active",),
        ip_address=ip_address,
    )
    record.status = "trashed"
    record.trashed_at = _utc_now()
    record_security_event(
        db,
        user_id=actor.id,
        file_id=record.id,
        category="upload",
        action="file_trashed",
        outcome="success",
        detail=f"Moved '{record.original_filename}' to Trash.",
        ip_address=ip_address,
    )
    db.refresh(record)
    return to_file_response(record)


def restore_user_file(
    *,
    db: Session,
    actor: User,
    file_id: uuid.UUID,
    ip_address: str | None = None,
) -> FileRecordResponse:
    """Restore a trashed file back into the active workspace."""
    record = authorize_file_action(
        db,
        actor=actor,
        file_id=file_id,
        action=PermissionAction.DELETE,
        allowed_states=("trashed",),
        ip_address=ip_address,
    )
    record.status = "active"
    record.trashed_at = None
    record_security_event(
        db,
        user_id=actor.id,
        file_id=record.id,
        category="upload",
        action="file_restored",
        outcome="success",
        detail=f"Restored '{record.original_filename}' from Trash.",
        ip_address=ip_address,
    )
    db.refresh(record)
    return to_file_response(record)
