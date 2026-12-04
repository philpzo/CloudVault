"""Folder hierarchy creation, navigation, circular-move prevention, and zero-trust checks."""

import re
import uuid

from fastapi import HTTPException, status
from sqlalchemy import asc, func, select
from sqlalchemy.orm import Session

from app.core.permissions import PermissionAction
from app.models.file_record import FileRecord
from app.models.folder import Folder
from app.models.user import User
from app.schemas.files import BreadcrumbItem
from app.schemas.folders import FolderSummaryResponse
from app.services.permission_service import authorize_folder_action, verify_active_actor
from app.services.security_log_service import record_security_event

_INVALID_FOLDER_CHARS_RE = re.compile(r"[\x00-\x1f\x7f/\\]")


def sanitize_folder_name(raw_name: str) -> str:
    """Validate and normalize a folder name."""
    cleaned = " ".join(raw_name.strip().split())
    if not cleaned or cleaned in {".", ".."}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Folder name must not be empty.",
        )
    if _INVALID_FOLDER_CHARS_RE.search(cleaned):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Folder name contains invalid path or control characters.",
        )
    return cleaned[:120]


def require_owned_folder(
    db: Session,
    *,
    user_id: uuid.UUID,
    folder_id: uuid.UUID,
) -> Folder:
    """Return a folder belonging to user_id or raise 404."""
    folder = db.scalar(
        select(Folder).where(Folder.id == folder_id, Folder.owner_id == user_id)
    )
    if folder is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Folder was not found.",
        )
    return folder


def _assert_unique_sibling_name(
    db: Session,
    *,
    user_id: uuid.UUID,
    parent_id: uuid.UUID | None,
    name: str,
    exclude_folder_id: uuid.UUID | None = None,
) -> None:
    stmt = select(Folder).where(
        Folder.owner_id == user_id,
        Folder.parent_id == parent_id,
        func.lower(Folder.name) == name.lower(),
    )
    if exclude_folder_id is not None:
        stmt = stmt.where(Folder.id != exclude_folder_id)

    if db.scalar(stmt) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A folder named '{name}' already exists in this location.",
        )


def build_folder_breadcrumbs(
    db: Session,
    *,
    user_id: uuid.UUID,
    folder_id: uuid.UUID | None,
) -> list[BreadcrumbItem]:
    """Walk parent pointers safely to return root-to-leaf breadcrumbs."""
    crumbs: list[BreadcrumbItem] = []
    seen: set[uuid.UUID] = set()
    current_id = folder_id

    while current_id is not None:
        if current_id in seen:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Detected circular folder reference.",
            )
        seen.add(current_id)
        folder = require_owned_folder(db, user_id=user_id, folder_id=current_id)
        crumbs.append(BreadcrumbItem(id=folder.id, name=folder.name))
        current_id = folder.parent_id

    crumbs.reverse()
    return crumbs


def _build_folder_summaries(
    db: Session,
    *,
    user_id: uuid.UUID,
    folders: list[Folder],
) -> list[FolderSummaryResponse]:
    if not folders:
        return []

    folder_ids = [f.id for f in folders]

    subfolder_rows = db.execute(
        select(Folder.parent_id, func.count(Folder.id))
        .where(Folder.owner_id == user_id, Folder.parent_id.in_(folder_ids))
        .group_by(Folder.parent_id)
    ).all()
    subfolder_counts = {row[0]: int(row[1]) for row in subfolder_rows}

    file_rows = db.execute(
        select(FileRecord.folder_id, func.count(FileRecord.id))
        .where(
            FileRecord.owner_id == user_id,
            FileRecord.status == "active",
            FileRecord.folder_id.in_(folder_ids),
        )
        .group_by(FileRecord.folder_id)
    ).all()
    file_counts = {row[0]: int(row[1]) for row in file_rows}

    return [
        FolderSummaryResponse(
            id=f.id,
            parent_id=f.parent_id,
            name=f.name,
            subfolder_count=subfolder_counts.get(f.id, 0),
            file_count=file_counts.get(f.id, 0),
            created_at=f.created_at,
            updated_at=f.updated_at,
        )
        for f in folders
    ]


def to_folder_summary(db: Session, *, user_id: uuid.UUID, folder: Folder) -> FolderSummaryResponse:
    """Serialize a single Folder with child counts."""
    return _build_folder_summaries(db, user_id=user_id, folders=[folder])[0]


def create_folder(
    db: Session,
    *,
    actor: User,
    name: str,
    parent_id: uuid.UUID | None = None,
    ip_address: str | None = None,
) -> FolderSummaryResponse:
    """Create a new folder inside root or an authorized parent folder."""
    verify_active_actor(actor)
    clean_name = sanitize_folder_name(name)
    if parent_id is not None:
        authorize_folder_action(
            db,
            actor=actor,
            folder_id=parent_id,
            action=PermissionAction.UPLOAD,
            ip_address=ip_address,
        )

    _assert_unique_sibling_name(
        db,
        user_id=actor.id,
        parent_id=parent_id,
        name=clean_name,
    )

    folder = Folder(
        owner_id=actor.id,
        parent_id=parent_id,
        name=clean_name,
    )
    db.add(folder)
    db.flush()
    record_security_event(
        db,
        user_id=actor.id,
        category="access",
        action="folder_created",
        outcome="success",
        detail=f"Created folder '{clean_name}'.",
        ip_address=ip_address,
    )
    db.refresh(folder)
    return to_folder_summary(db, user_id=actor.id, folder=folder)


def list_folders(
    db: Session,
    *,
    actor: User,
    parent_id: uuid.UUID | None = None,
    include_all: bool = False,
    ip_address: str | None = None,
) -> list[FolderSummaryResponse]:
    """List folders owned by the user, either flat or within a specific parent."""
    verify_active_actor(actor)
    stmt = select(Folder).where(Folder.owner_id == actor.id)
    if not include_all:
        if parent_id is not None:
            authorize_folder_action(
                db,
                actor=actor,
                folder_id=parent_id,
                action=PermissionAction.READ,
                ip_address=ip_address,
            )
        stmt = stmt.where(Folder.parent_id == parent_id)

    folders = list(db.scalars(stmt.order_by(asc(func.lower(Folder.name)))))
    return _build_folder_summaries(db, user_id=actor.id, folders=folders)


def update_folder(
    db: Session,
    *,
    actor: User,
    folder_id: uuid.UUID,
    new_name: str | None,
    update_parent: bool,
    new_parent_id: uuid.UUID | None,
    ip_address: str | None = None,
) -> FolderSummaryResponse:
    """Rename or move a folder while enforcing zero-trust checks and blocking cycles."""
    action = PermissionAction.MOVE if update_parent else PermissionAction.RENAME
    folder = authorize_folder_action(
        db,
        actor=actor,
        folder_id=folder_id,
        action=action,
        ip_address=ip_address,
    )

    target_name = sanitize_folder_name(new_name) if new_name is not None else folder.name
    target_parent_id = new_parent_id if update_parent else folder.parent_id

    if update_parent and target_parent_id is not None:
        if target_parent_id == folder.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot move a folder into itself.",
            )

        cursor: uuid.UUID | None = target_parent_id
        visited: set[uuid.UUID] = set()
        while cursor is not None:
            if cursor == folder.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot move a folder into one of its subfolders.",
                )
            if cursor in visited:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid folder hierarchy detected.",
                )
            visited.add(cursor)
            parent_folder = authorize_folder_action(
                db,
                actor=actor,
                folder_id=cursor,
                action=PermissionAction.READ,
                ip_address=ip_address,
            )
            cursor = parent_folder.parent_id

    if target_name != folder.name or target_parent_id != folder.parent_id:
        _assert_unique_sibling_name(
            db,
            user_id=actor.id,
            parent_id=target_parent_id,
            name=target_name,
            exclude_folder_id=folder.id,
        )

    folder.name = target_name
    folder.parent_id = target_parent_id
    folder_action = (
        "folder_moved"
        if update_parent and new_name is None
        else "folder_renamed"
        if new_name is not None and not update_parent
        else "folder_updated"
    )
    record_security_event(
        db,
        user_id=actor.id,
        category="access",
        action=folder_action,
        outcome="success",
        detail=f"Updated folder '{folder.name}' ({folder_action}).",
        ip_address=ip_address,
    )
    db.refresh(folder)
    return to_folder_summary(db, user_id=actor.id, folder=folder)


def delete_empty_folder(
    db: Session,
    *,
    actor: User,
    folder_id: uuid.UUID,
    ip_address: str | None = None,
) -> None:
    """Delete a folder only after zero-trust authorization and empty check."""
    folder = authorize_folder_action(
        db,
        actor=actor,
        folder_id=folder_id,
        action=PermissionAction.DELETE,
        ip_address=ip_address,
    )

    child_folders = db.scalar(
        select(func.count(Folder.id)).where(
            Folder.owner_id == actor.id,
            Folder.parent_id == folder.id,
        )
    ) or 0
    child_files = db.scalar(
        select(func.count(FileRecord.id)).where(
            FileRecord.owner_id == actor.id,
            FileRecord.folder_id == folder.id,
            FileRecord.status == "active",
        )
    ) or 0

    if child_folders > 0 or child_files > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Folder '{folder.name}' is not empty "
                f"({child_folders} subfolders, {child_files} files). "
                "Move or delete contents before deleting the folder."
            ),
        )

    stale_records = list(
        db.scalars(
            select(FileRecord).where(
                FileRecord.owner_id == actor.id,
                FileRecord.folder_id == folder.id,
                FileRecord.status != "active",
            )
        )
    )
    for stale in stale_records:
        stale.folder_id = None

    folder_name = folder.name
    db.delete(folder)
    record_security_event(
        db,
        user_id=actor.id,
        category="access",
        action="folder_deleted",
        outcome="success",
        detail=f"Deleted empty folder '{folder_name}'.",
        ip_address=ip_address,
    )
