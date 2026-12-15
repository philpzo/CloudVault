"""File upload, search/pagination, detail, download, rename/move, and deletion endpoints."""

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.adapters.storage import StorageAdapter
from app.api.deps import get_current_user, get_storage_adapter
from app.core.config import Settings, get_settings
from app.database.session import get_db
from app.models.user import User
from app.schemas.files import (
    AbortUploadResponse,
    ActivityListResponse,
    ActivityLogResponse,
    CompleteUploadRequest,
    DeleteFileResponse,
    DownloadUrlResponse,
    FileDetailResponse,
    FileListResponse,
    FileRecordResponse,
    ReconcileStorageResponse,
    StarFileRequest,
    UpdateFileRequest,
    UploadUrlRequest,
    UploadUrlResponse,
)
from app.services.file_service import (
    abort_pending_upload,
    complete_upload,
    delete_file,
    generate_file_download_url,
    get_file_detail,
    initiate_upload,
    list_user_activities,
    list_user_files,
    open_file_thumbnail_stream,
    reconcile_user_storage_consistency,
    reprocess_user_file,
    update_file_metadata,
)

router = APIRouter(prefix="/files", tags=["Files"])


@router.get(
    "",
    response_model=FileListResponse,
    summary="List active files with pagination, search, filtering, and sorting",
)
async def get_files(
    request: Request,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    search: str | None = Query(default=None, max_length=120),
    file_type: str | None = Query(default=None, max_length=32),
    folder_id: uuid.UUID | None = Query(default=None),
    root_only: bool = Query(default=False),
    starred: bool | None = Query(default=None),
    trashed: bool = Query(default=False),
    sort_by: Literal["name", "size", "date"] = Query(default="date"),
    sort_order: Literal["asc", "desc"] = Query(default="desc"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileListResponse:
    """Return active, starred, or trashed uploaded files owned by the current user."""
    client_ip = request.client.host if request.client else None
    return list_user_files(
        db=db,
        actor=current_user,
        page=page,
        page_size=page_size,
        search=search,
        file_type=file_type,
        folder_id=folder_id,
        root_only=root_only,
        starred=starred,
        trashed=trashed,
        sort_by=sort_by,
        sort_order=sort_order,
        ip_address=client_ip,
    )


@router.get(
    "/activities",
    response_model=ActivityListResponse,
    summary="List file and security activity logs for the authenticated user",
)
async def get_file_activities(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityListResponse:
    """Return upload, access, and security audit entries for the current user."""
    entries = list_user_activities(db=db, user_id=current_user.id)
    return ActivityListResponse(
        items=[ActivityLogResponse.model_validate(entry) for entry in entries]
    )


@router.post(
    "/reconcile",
    response_model=ReconcileStorageResponse,
    summary="Reconcile user storage metadata and quota against MinIO",
)
async def reconcile_storage(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
) -> ReconcileStorageResponse:
    """Clean expired pending uploads, detect missing objects, and recalculate quota."""
    return reconcile_user_storage_consistency(
        db=db,
        storage=storage,
        user_id=current_user.id,
    )


@router.post(
    "/upload-url",
    response_model=UploadUrlResponse,
    summary="Validate metadata and generate a short-lived presigned upload URL",
)
async def create_upload_url(
    payload: UploadUrlRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
    settings: Settings = Depends(get_settings),
) -> UploadUrlResponse:
    """Issue a signed direct-to-MinIO PUT URL for an authenticated user."""
    client_ip = request.client.host if request.client else None
    return initiate_upload(
        db=db,
        storage=storage,
        user=current_user,
        filename=payload.filename,
        content_type=payload.content_type,
        size_bytes=payload.size_bytes,
        folder_id=payload.folder_id,
        settings=settings,
        ip_address=client_ip,
    )


@router.post(
    "/complete",
    response_model=FileRecordResponse,
    summary="Verify uploaded object in MinIO and activate file metadata",
)
async def complete_file_upload(
    payload: CompleteUploadRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
    settings: Settings = Depends(get_settings),
) -> FileRecordResponse:
    """Verify object existence, actual size, quota, and magic bytes before activation."""
    client_ip = request.client.host if request.client else None
    return complete_upload(
        db=db,
        storage=storage,
        user=current_user,
        file_id=payload.file_id,
        settings=settings,
        ip_address=client_ip,
    )


@router.get(
    "/{file_id}",
    response_model=FileDetailResponse,
    summary="Get detailed file metadata and storage verification status",
)
async def get_single_file(
    file_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
) -> FileDetailResponse:
    """Return file detail including breadcrumbs and live object check."""
    client_ip = request.client.host if request.client else None
    return get_file_detail(
        db=db,
        storage=storage,
        actor=current_user,
        file_id=file_id,
        ip_address=client_ip,
    )


@router.get(
    "/{file_id}/download-url",
    response_model=DownloadUrlResponse,
    summary="Generate a short-lived signed download URL for an authorized file",
)
async def get_download_url(
    file_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
    settings: Settings = Depends(get_settings),
) -> DownloadUrlResponse:
    """Authenticate, authorize download, verify object existence, and sign download URL."""
    client_ip = request.client.host if request.client else None
    return generate_file_download_url(
        db=db,
        storage=storage,
        actor=current_user,
        file_id=file_id,
        settings=settings,
        ip_address=client_ip,
    )


@router.get(
    "/{file_id}/thumbnail",
    summary="Stream generated image thumbnail through authenticated authorization check",
)
async def get_file_thumbnail(
    file_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
) -> StreamingResponse:
    """Stream private PNG thumbnail for authorized image files."""
    client_ip = request.client.host if request.client else None
    chunks = open_file_thumbnail_stream(
        db=db,
        storage=storage,
        actor=current_user,
        file_id=file_id,
        ip_address=client_ip,
    )
    return StreamingResponse(
        chunks,
        media_type="image/png",
        headers={
            "Cache-Control": "private, max-age=300",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post(
    "/{file_id}/reprocess",
    response_model=FileRecordResponse,
    summary="Retry or trigger background file inspection and malware scan",
)
async def trigger_file_reprocess(
    file_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> FileRecordResponse:
    """Re-enqueue background inspection, thumbnailing, and malware scanning."""
    client_ip = request.client.host if request.client else None
    return reprocess_user_file(
        db=db,
        actor=current_user,
        file_id=file_id,
        settings=settings,
        ip_address=client_ip,
    )


@router.patch(
    "/{file_id}",
    response_model=FileRecordResponse,
    summary="Rename or move an active file",
)
async def patch_file(
    file_id: uuid.UUID,
    payload: UpdateFileRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileRecordResponse:
    """Rename a file or move it into another owned folder (or root when null)."""
    client_ip = request.client.host if request.client else None
    return update_file_metadata(
        db=db,
        actor=current_user,
        file_id=file_id,
        new_name=payload.name,
        update_folder="folder_id" in payload.model_fields_set,
        new_folder_id=payload.folder_id,
        ip_address=client_ip,
    )


@router.delete(
    "/{file_id}",
    response_model=DeleteFileResponse,
    summary="Delete a file from private object storage and metadata database",
)
async def remove_file(
    file_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
) -> DeleteFileResponse:
    """Delete object from MinIO, mark file deleted, and reclaim user quota."""
    client_ip = request.client.host if request.client else None
    record = delete_file(
        db=db,
        storage=storage,
        actor=current_user,
        file_id=file_id,
        ip_address=client_ip,
    )
    return DeleteFileResponse(
        file_id=record.id,
        status=record.status,
        message="File deleted successfully.",
    )


@router.post(
    "/{file_id}/star",
    response_model=FileRecordResponse,
    summary="Star or unstar an active file",
)
async def toggle_star_file(
    file_id: uuid.UUID,
    payload: StarFileRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileRecordResponse:
    """Persist starred flag for fast retrieval in Starred view."""
    from app.services.file_service import set_file_starred

    client_ip = request.client.host if request.client else None
    return set_file_starred(
        db=db,
        actor=current_user,
        file_id=file_id,
        starred=payload.starred,
        ip_address=client_ip,
    )


@router.post(
    "/{file_id}/trash",
    response_model=FileRecordResponse,
    summary="Move an active file to Trash",
)
async def move_file_to_trash(
    file_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileRecordResponse:
    """Soft-delete file into Trash so user can restore or permanently remove it."""
    from app.services.file_service import trash_user_file

    client_ip = request.client.host if request.client else None
    return trash_user_file(
        db=db,
        actor=current_user,
        file_id=file_id,
        ip_address=client_ip,
    )


@router.post(
    "/{file_id}/restore",
    response_model=FileRecordResponse,
    summary="Restore a file from Trash",
)
async def restore_file_from_trash(
    file_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileRecordResponse:
    """Restore a trashed file back to active workspace."""
    from app.services.file_service import restore_user_file

    client_ip = request.client.host if request.client else None
    return restore_user_file(
        db=db,
        actor=current_user,
        file_id=file_id,
        ip_address=client_ip,
    )


@router.post(
    "/{file_id}/abort",
    response_model=AbortUploadResponse,
    summary="Cancel a pending upload and clean up any partial MinIO object",
)
async def abort_file_upload(
    file_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
) -> AbortUploadResponse:
    """Clean up failed or cancelled pending uploads."""
    client_ip = request.client.host if request.client else None
    record = abort_pending_upload(
        db=db,
        storage=storage,
        user=current_user,
        file_id=file_id,
        ip_address=client_ip,
    )
    return AbortUploadResponse(
        file_id=record.id,
        status=record.status,
        message="Pending upload cleaned up.",
    )
