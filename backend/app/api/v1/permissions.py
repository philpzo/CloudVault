"""Zero-trust permission management and share authorization endpoints."""

import uuid

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.permissions import PermissionAction
from app.database.session import get_db
from app.models.user import User
from app.schemas.permissions import (
    GrantPermissionRequest,
    PermissionListResponse,
    PermissionResponse,
    ShareAuthorizeResponse,
)
from app.services.permission_service import (
    authorize_file_action,
    grant_file_permission,
    list_file_permissions,
    revoke_permission,
)
from app.services.security_log_service import record_security_event

router = APIRouter(prefix="/permissions", tags=["Zero-Trust Permissions"])


@router.post(
    "/files/{file_id}",
    response_model=PermissionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Grant an explicit permission action on an owned file",
)
async def create_file_permission(
    file_id: uuid.UUID,
    payload: GrantPermissionRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PermissionResponse:
    """Owner-only grant of an explicit PermissionAction to another active user."""
    client_ip = request.client.host if request.client else None
    perm = grant_file_permission(
        db,
        actor=current_user,
        file_id=file_id,
        grantee_email=str(payload.grantee_email),
        action=payload.action,
        expires_at=payload.expires_at,
        ip_address=client_ip,
    )
    return PermissionResponse.model_validate(perm)


@router.get(
    "/files/{file_id}",
    response_model=PermissionListResponse,
    summary="List explicit permissions granted on an owned file",
)
async def get_file_permissions(
    file_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PermissionListResponse:
    """Owner-only listing of resource permission grants."""
    client_ip = request.client.host if request.client else None
    perms = list_file_permissions(
        db,
        actor=current_user,
        file_id=file_id,
        ip_address=client_ip,
    )
    return PermissionListResponse(
        items=[PermissionResponse.model_validate(p) for p in perms]
    )


@router.delete(
    "/{permission_id}",
    response_model=PermissionResponse,
    summary="Revoke an active resource permission grant",
)
async def delete_permission(
    permission_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PermissionResponse:
    """Owner-only revocation of an explicit permission grant."""
    client_ip = request.client.host if request.client else None
    perm = revoke_permission(
        db,
        actor=current_user,
        permission_id=permission_id,
        ip_address=client_ip,
    )
    return PermissionResponse.model_validate(perm)


@router.post(
    "/files/{file_id}/authorize-share",
    response_model=ShareAuthorizeResponse,
    summary="Evaluate zero-trust authorization for sharing a file",
)
async def authorize_file_share(
    file_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ShareAuthorizeResponse:
    """Deny-by-default authorization check for share link generation."""
    client_ip = request.client.host if request.client else None
    record = authorize_file_action(
        db,
        actor=current_user,
        file_id=file_id,
        action=PermissionAction.SHARE,
        allowed_states=("active",),
        ip_address=client_ip,
    )
    record_security_event(
        db,
        user_id=current_user.id,
        action="share_authorized",
        outcome="success",
        detail=f"Authorized share action on '{record.original_filename}'.",
        file_id=record.id,
        ip_address=client_ip,
    )
    return ShareAuthorizeResponse(
        file_id=record.id,
        action=PermissionAction.SHARE.value,
        authorized=True,
        message="Share operation authorized.",
    )
