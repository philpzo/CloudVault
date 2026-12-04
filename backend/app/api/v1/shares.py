"""Share link management and controlled public share access endpoints."""

import uuid

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.adapters.storage import StorageAdapter
from app.api.deps import (
    get_current_user,
    get_optional_current_user,
    get_storage_adapter,
)
from app.core.security import enforce_public_share_rate_limit
from app.database.session import get_db
from app.models.user import User
from app.schemas.shares import (
    CreateShareRequest,
    CreateShareResponse,
    PublicShareInfoResponse,
    RevokeShareResponse,
    ShareListResponse,
    ShareResponse,
)
from app.services.share_service import (
    create_share_link,
    get_owned_share_detail,
    get_public_share_info,
    list_user_shares,
    prepare_public_share_download,
    revoke_share_link,
)

shares_router = APIRouter(prefix="/shares", tags=["Sharing"])
public_shares_router = APIRouter(prefix="/public/shares", tags=["Public Sharing"])


@shares_router.post(
    "",
    response_model=CreateShareResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate an expiring, optionally recipient-restricted share link",
)
async def create_share(
    payload: CreateShareRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CreateShareResponse:
    """Authorize share permission and create a hashed expiring share link."""
    client_ip = request.client.host if request.client else None
    return create_share_link(
        db,
        actor=current_user,
        file_id=payload.file_id,
        expires_in_minutes=payload.expires_in_minutes,
        recipient_email=str(payload.recipient_email) if payload.recipient_email else None,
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
    summary="Validate a public share token and return safe file metadata",
    dependencies=[Depends(enforce_public_share_rate_limit)],
)
async def inspect_public_share(
    token: str,
    request: Request,
    requester: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> PublicShareInfoResponse:
    """Validate share status, expiry, file availability, and optional recipient."""
    client_ip = request.client.host if request.client else None
    return get_public_share_info(
        db,
        raw_token=token,
        requester=requester,
        ip_address=client_ip,
    )


@public_shares_router.get(
    "/{token}/download",
    summary="Stream a shared file after real-time revocation and expiry validation",
    dependencies=[Depends(enforce_public_share_rate_limit)],
)
async def download_public_share(
    token: str,
    request: Request,
    requester: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
) -> StreamingResponse:
    """Validate share at download time and stream bytes directly through backend proxy."""
    client_ip = request.client.host if request.client else None
    _, file_record = prepare_public_share_download(
        db,
        storage=storage,
        raw_token=token,
        requester=requester,
        ip_address=client_ip,
    )
    safe_name = (
        file_record.sanitized_filename.replace('"', "")
        .replace("\r", "")
        .replace("\n", "")
        .replace(";", "_")
        .replace("\\", "_")
    )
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
