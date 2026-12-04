"""Folder hierarchy management endpoints with zero-trust authorization."""

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.permissions import PermissionAction
from app.database.session import get_db
from app.models.user import User
from app.schemas.folders import (
    CreateFolderRequest,
    DeleteFolderResponse,
    FolderDetailResponse,
    FolderListResponse,
    FolderSummaryResponse,
    UpdateFolderRequest,
)
from app.services.file_service import list_user_files
from app.services.folder_service import (
    build_folder_breadcrumbs,
    create_folder,
    delete_empty_folder,
    list_folders,
    to_folder_summary,
    update_folder,
)
from app.services.permission_service import authorize_folder_action

router = APIRouter(prefix="/folders", tags=["Folders"])


@router.post(
    "",
    response_model=FolderSummaryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new folder",
)
async def create_user_folder(
    payload: CreateFolderRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FolderSummaryResponse:
    """Create a user-owned folder at root or inside an authorized parent folder."""
    client_ip = request.client.host if request.client else None
    return create_folder(
        db=db,
        actor=current_user,
        name=payload.name,
        parent_id=payload.parent_id,
        ip_address=client_ip,
    )


@router.get(
    "",
    response_model=FolderListResponse,
    summary="List folders belonging to the authenticated user",
)
async def get_user_folders(
    request: Request,
    parent_id: uuid.UUID | None = Query(default=None),
    include_all: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FolderListResponse:
    """List root folders, child folders of parent_id, or all owned folders."""
    client_ip = request.client.host if request.client else None
    items = list_folders(
        db=db,
        actor=current_user,
        parent_id=parent_id,
        include_all=include_all,
        ip_address=client_ip,
    )
    return FolderListResponse(items=items, total=len(items))


@router.get(
    "/{folder_id}",
    response_model=FolderDetailResponse,
    summary="Get folder details, breadcrumbs, child folders, and files",
)
async def get_folder_detail(
    folder_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FolderDetailResponse:
    """Return folder metadata, breadcrumb trail, subfolders, and active files."""
    client_ip = request.client.host if request.client else None
    folder = authorize_folder_action(
        db,
        actor=current_user,
        folder_id=folder_id,
        action=PermissionAction.READ,
        ip_address=client_ip,
    )
    breadcrumbs = build_folder_breadcrumbs(
        db,
        user_id=current_user.id,
        folder_id=folder.id,
    )
    subfolders = list_folders(
        db=db,
        actor=current_user,
        parent_id=folder.id,
        include_all=False,
        ip_address=client_ip,
    )
    files_page = list_user_files(
        db=db,
        actor=current_user,
        folder_id=folder.id,
        page=1,
        page_size=100,
        ip_address=client_ip,
    )
    return FolderDetailResponse(
        folder=to_folder_summary(db, user_id=current_user.id, folder=folder),
        breadcrumbs=breadcrumbs,
        subfolders=subfolders,
        files=files_page.items,
    )


@router.patch(
    "/{folder_id}",
    response_model=FolderSummaryResponse,
    summary="Rename or move a folder",
)
async def patch_folder(
    folder_id: uuid.UUID,
    payload: UpdateFolderRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FolderSummaryResponse:
    """Rename a folder or move it to another parent while blocking cycles."""
    client_ip = request.client.host if request.client else None
    return update_folder(
        db=db,
        actor=current_user,
        folder_id=folder_id,
        new_name=payload.name,
        update_parent="parent_id" in payload.model_fields_set,
        new_parent_id=payload.parent_id,
        ip_address=client_ip,
    )


@router.delete(
    "/{folder_id}",
    response_model=DeleteFolderResponse,
    summary="Delete an empty folder",
)
async def remove_folder(
    folder_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DeleteFolderResponse:
    """Safely delete an empty folder; non-empty folders return 409 Conflict."""
    client_ip = request.client.host if request.client else None
    delete_empty_folder(
        db=db,
        actor=current_user,
        folder_id=folder_id,
        ip_address=client_ip,
    )
    return DeleteFolderResponse(
        id=folder_id,
        message="Folder deleted successfully.",
    )
