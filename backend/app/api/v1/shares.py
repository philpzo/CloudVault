"""Share link management, Shared with Me, folder sharing, and protected preview endpoints."""

import secrets
import uuid

from fastapi import APIRouter, Depends, Query, Request, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.adapters.storage import StorageAdapter
from app.api.deps import (
    get_current_user,
    get_optional_current_user,
    get_storage_adapter,
)
from app.core.config import Settings, get_settings
from app.core.security import enforce_public_share_rate_limit
from app.database.session import get_db
from app.models.user import User
from app.schemas.shares import (
    CreateShareRequest,
    CreateShareResponse,
    OpenShareSessionResponse,
    PreviewContentResponse,
    PublicShareInfoResponse,
    RevokeShareResponse,
    SharedFolderContentsResponse,
    SharedWithMeListResponse,
    ShareListResponse,
    ShareResponse,
)
from app.services.share_service import (
    create_share_link,
    get_owned_share_detail,
    get_public_share_info,
    get_shared_folder_contents,
    get_shared_preview_descriptor,
    list_shared_with_me,
    list_user_shares,
    open_share_session,
    prepare_public_share_download,
    prepare_recipient_share_download,
    prepare_shared_preview_stream,
    revoke_share_link,
)

shares_router = APIRouter(prefix="/shares", tags=["Sharing"])
public_shares_router = APIRouter(prefix="/public/shares", tags=["Public Sharing"])

_ANON_VIEWER_COOKIE = "cv_viewer_id"


def _sanitize_header_filename(raw_name: str) -> str:
    return (
        raw_name.replace('"', "")
        .replace("\r", "")
        .replace("\n", "")
        .replace(";", "_")
        .replace("\\", "_")
        or "file"
    )


def _protected_preview_headers(filename: str) -> dict[str, str]:
    safe_name = _sanitize_header_filename(filename)
    return {
        "Content-Disposition": f'inline; filename="{safe_name}"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        "Pragma": "no-cache",
        "Expires": "0",
        "X-Robots-Tag": "noindex, nofollow",
    }


def _resolve_anon_viewer_id(
    request: Request,
    response: Response | None,
    requester: User | None,
    settings: Settings,
) -> str | None:
    if requester is not None:
        return None
    existing = request.cookies.get(_ANON_VIEWER_COOKIE)
    if existing:
        return existing
    header_id = request.headers.get("X-Viewer-Session")
    if header_id:
        return header_id[:128]
    if response is None:
        return None
    generated = secrets.token_urlsafe(24)
    response.set_cookie(
        key=_ANON_VIEWER_COOKIE,
        value=generated,
        max_age=60 * 60 * 24,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        path="/",
    )
    return generated


@shares_router.post(
    "",
    response_model=CreateShareResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate an expiring, optionally recipient-restricted file or folder share link",
)
async def create_share(
    payload: CreateShareRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> CreateShareResponse:
    """Authorize share permission and create a hashed expiring share link."""
    client_ip = request.client.host if request.client else None
    return create_share_link(
        db,
        actor=current_user,
        file_id=payload.file_id,
        folder_id=payload.folder_id,
        expires_in_minutes=payload.expires_in_minutes,
        recipient_email=str(payload.recipient_email) if payload.recipient_email else None,
        permission_mode=payload.permission_mode or "view_and_download",
        view_duration_minutes=payload.view_duration_minutes,
        settings=settings,
        ip_address=client_ip,
    )


@shares_router.get(
    "",
    response_model=ShareListResponse,
    summary="List share links owned by the authenticated user",
)
async def get_shares(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ShareListResponse:
    """Return active, expired, and revoked share links created by the current user."""
    items = list_user_shares(db, actor=current_user)
    return ShareListResponse(items=items, total=len(items))


@shares_router.get(
    "/shared-with-me",
    response_model=SharedWithMeListResponse,
    summary="List files and folders shared with the authenticated recipient",
)
async def get_shared_with_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SharedWithMeListResponse:
    """Return active incoming shares and verification-pending invitations."""
    return list_shared_with_me(db, actor=current_user)


@shares_router.post(
    "/shared-with-me/{share_id}/open",
    response_model=OpenShareSessionResponse,
    summary="Start or resume a recipient share viewing session",
)
async def open_recipient_share(
    share_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OpenShareSessionResponse:
    """Start per-recipient View Only countdown when first opened."""
    client_ip = request.client.host if request.client else None
    return open_share_session(
        db,
        share_id=share_id,
        requester=current_user,
        ip_address=client_ip,
    )


@shares_router.get(
    "/shared-with-me/{share_id}/folder-contents",
    response_model=SharedFolderContentsResponse,
    summary="Browse files and subfolders inside a shared folder",
)
async def list_recipient_shared_folder(
    share_id: uuid.UUID,
    request: Request,
    sub_folder_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SharedFolderContentsResponse:
    """Browse authorized contents scoped strictly within the shared folder hierarchy."""
    client_ip = request.client.host if request.client else None
    return get_shared_folder_contents(
        db,
        share_id=share_id,
        sub_folder_id=sub_folder_id,
        requester=current_user,
        ip_address=client_ip,
    )


@shares_router.get(
    "/shared-with-me/{share_id}/preview",
    summary="Retrieve protected preview metadata or watermarked inline media stream",
)
async def preview_recipient_share(
    share_id: uuid.UUID,
    request: Request,
    file_id: uuid.UUID | None = Query(default=None),
    raw: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
):
    """Serve non-downloadable watermarked preview bytes or structured preview JSON."""
    client_ip = request.client.host if request.client else None
    if raw:
        file_record, media_type, custom_bytes = prepare_shared_preview_stream(
            db,
            storage=storage,
            share_id=share_id,
            file_id=file_id,
            requester=current_user,
            ip_address=client_ip,
        )
        headers = _protected_preview_headers(file_record.sanitized_filename)
        if custom_bytes is not None:
            return Response(content=custom_bytes, media_type=media_type, headers=headers)
        return StreamingResponse(
            storage.iter_object_chunks(file_record.object_key),
            media_type=media_type,
            headers=headers,
        )

    return get_shared_preview_descriptor(
        db,
        storage=storage,
        share_id=share_id,
        file_id=file_id,
        requester=current_user,
        ip_address=client_ip,
    )


@shares_router.get(
    "/shared-with-me/{share_id}/download",
    summary="Download original file from an active View and Download recipient share",
)
async def download_recipient_share(
    share_id: uuid.UUID,
    request: Request,
    file_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
) -> StreamingResponse:
    """Stream original bytes when allowed, strictly returning 403 for View Only shares."""
    client_ip = request.client.host if request.client else None
    _, file_record = prepare_recipient_share_download(
        db,
        storage=storage,
        share_id=share_id,
        file_id=file_id,
        requester=current_user,
        ip_address=client_ip,
    )
    safe_name = _sanitize_header_filename(file_record.sanitized_filename)
    return StreamingResponse(
        storage.iter_object_chunks(file_record.object_key),
        media_type=file_record.mime_type,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}"',
            "X-Content-Type-Options": "nosniff",
            "X-Download-Options": "noopen",
            "Cache-Control": "no-store",
        },
    )


@shares_router.get(
    "/{share_id}",
    response_model=ShareResponse,
    summary="Get detailed share link metadata and access statistics",
)
async def get_share_detail(
    share_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ShareResponse:
    """Return details for a share link owned by the authenticated user."""
    client_ip = request.client.host if request.client else None
    return get_owned_share_detail(
        db,
        actor=current_user,
        share_id=share_id,
        ip_address=client_ip,
    )


@shares_router.delete(
    "/{share_id}",
    response_model=RevokeShareResponse,
    summary="Immediately revoke a share link",
)
async def delete_share(
    share_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RevokeShareResponse:
    """Revoke an owned share link immediately."""
    client_ip = request.client.host if request.client else None
    share = revoke_share_link(
        db,
        actor=current_user,
        share_id=share_id,
        ip_address=client_ip,
    )
    return RevokeShareResponse(
        id=share.id,
        status=share.status,
        revoked_at=share.revoked_at,  # type: ignore[arg-type]
        message="Share link revoked immediately.",
    )


@public_shares_router.get(
    "/{token}",
    response_model=PublicShareInfoResponse,
    summary="Validate a public share token and return safe file or folder metadata",
    dependencies=[Depends(enforce_public_share_rate_limit)],
)
async def inspect_public_share(
    token: str,
    request: Request,
    requester: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> PublicShareInfoResponse:
    """Validate share status, expiry, target availability, and optional recipient."""
    client_ip = request.client.host if request.client else None
    anon_id = _resolve_anon_viewer_id(request, None, requester, settings)
    return get_public_share_info(
        db,
        raw_token=token,
        requester=requester,
        anonymous_viewer_id=anon_id,
        ip_address=client_ip,
    )


@public_shares_router.post(
    "/{token}/open",
    response_model=OpenShareSessionResponse,
    summary="Start or resume a public or authenticated viewing session",
    dependencies=[Depends(enforce_public_share_rate_limit)],
)
async def open_public_share(
    token: str,
    request: Request,
    response: Response,
    requester: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> OpenShareSessionResponse:
    """Start per-recipient View Only countdown when first opened."""
    client_ip = request.client.host if request.client else None
    anon_id = _resolve_anon_viewer_id(request, response, requester, settings)
    return open_share_session(
        db,
        raw_token=token,
        requester=requester,
        anonymous_viewer_id=anon_id,
        ip_address=client_ip,
    )


@public_shares_router.get(
    "/{token}/folder-contents",
    response_model=SharedFolderContentsResponse,
    summary="Browse files and subfolders inside a shared folder token",
    dependencies=[Depends(enforce_public_share_rate_limit)],
)
async def list_public_shared_folder(
    token: str,
    request: Request,
    response: Response,
    sub_folder_id: uuid.UUID | None = Query(default=None),
    requester: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SharedFolderContentsResponse:
    """Browse authorized contents scoped strictly within the shared folder hierarchy."""
    client_ip = request.client.host if request.client else None
    anon_id = _resolve_anon_viewer_id(request, response, requester, settings)
    return get_shared_folder_contents(
        db,
        raw_token=token,
        sub_folder_id=sub_folder_id,
        requester=requester,
        anonymous_viewer_id=anon_id,
        ip_address=client_ip,
    )


@public_shares_router.get(
    "/{token}/preview",
    summary="Retrieve protected preview metadata or watermarked inline stream for a public share token",
    dependencies=[Depends(enforce_public_share_rate_limit)],
)
async def preview_public_share(
    token: str,
    request: Request,
    response: Response,
    file_id: uuid.UUID | None = Query(default=None),
    raw: bool = Query(default=False),
    requester: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
    settings: Settings = Depends(get_settings),
):
    """Serve non-downloadable watermarked preview bytes or structured preview JSON."""
    client_ip = request.client.host if request.client else None
    anon_id = _resolve_anon_viewer_id(request, response, requester, settings)
    if raw:
        file_record, media_type, custom_bytes = prepare_shared_preview_stream(
            db,
            storage=storage,
            raw_token=token,
            file_id=file_id,
            requester=requester,
            anonymous_viewer_id=anon_id,
            ip_address=client_ip,
        )
        headers = _protected_preview_headers(file_record.sanitized_filename)
        if custom_bytes is not None:
            return Response(content=custom_bytes, media_type=media_type, headers=headers)
        return StreamingResponse(
            storage.iter_object_chunks(file_record.object_key),
            media_type=media_type,
            headers=headers,
        )

    return get_shared_preview_descriptor(
        db,
        storage=storage,
        raw_token=token,
        file_id=file_id,
        requester=requester,
        anonymous_viewer_id=anon_id,
        ip_address=client_ip,
    )


@public_shares_router.get(
    "/{token}/download",
    summary="Stream a shared file after real-time revocation, expiry, and View-Only validation",
    dependencies=[Depends(enforce_public_share_rate_limit)],
)
async def download_public_share(
    token: str,
    request: Request,
    file_id: uuid.UUID | None = Query(default=None),
    requester: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
) -> StreamingResponse:
    """Validate share at download time, enforce View Only block, and stream bytes."""
    client_ip = request.client.host if request.client else None
    _, file_record = prepare_public_share_download(
        db,
        storage=storage,
        raw_token=token,
        file_id=file_id,
        requester=requester,
        ip_address=client_ip,
    )
    safe_name = _sanitize_header_filename(file_record.sanitized_filename)
    stream = storage.iter_object_chunks(file_record.object_key)
    return StreamingResponse(
        stream,
        media_type=file_record.mime_type,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}"',
            "X-Content-Type-Options": "nosniff",
            "X-Download-Options": "noopen",
            "Cache-Control": "no-store",
        },
    )
