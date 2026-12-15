"""Centralized deny-by-default zero-trust authorization service."""

import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.permissions import PermissionAction, ResourceType
from app.core.security import normalize_email
from app.models.file_record import FileRecord
from app.models.folder import Folder
from app.models.resource_permission import ResourcePermission
from app.models.share import Share, ShareRecipientSession
from app.models.user import User
from app.services.security_log_service import record_security_event


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def verify_active_actor(actor: User) -> None:
    """Deny any actor that is missing or not in active status."""
    if actor is None or actor.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is not authorized to perform this action.",
        )


def _find_active_grants(
    db: Session,
    *,
    grantee_user_id: uuid.UUID,
    resource_type: ResourceType,
    resource_id: uuid.UUID,
) -> list[ResourcePermission]:
    now = _utc_now()
    rows = list(
        db.scalars(
            select(ResourcePermission).where(
                ResourcePermission.grantee_user_id == grantee_user_id,
                ResourcePermission.resource_type == resource_type.value,
                ResourcePermission.resource_id == resource_id,
                ResourcePermission.is_active.is_(True),
            )
        )
    )
    return [
        row
        for row in rows
        if row.expires_at is None or _ensure_utc(row.expires_at) > now
    ]


def get_ancestor_folder_ids(
    db: Session, start_folder_id: uuid.UUID | None
) -> list[uuid.UUID]:
    """Walk folder parents bottom-up with cycle protection and return ordered folder IDs."""
    ancestors: list[uuid.UUID] = []
    visited: set[uuid.UUID] = set()
    current_id = start_folder_id
    while current_id is not None and current_id not in visited:
        visited.add(current_id)
        ancestors.append(current_id)
        current_id = db.scalar(select(Folder.parent_id).where(Folder.id == current_id))
    return ancestors


def _find_inherited_grants(
    db: Session,
    *,
    grantee_user_id: uuid.UUID,
    resource_type: ResourceType,
    resource_id: uuid.UUID,
    ancestor_folder_ids: list[uuid.UUID],
) -> list[ResourcePermission]:
    grants = _find_active_grants(
        db,
        grantee_user_id=grantee_user_id,
        resource_type=resource_type,
        resource_id=resource_id,
    )
    for folder_id in ancestor_folder_ids:
        grants.extend(
            _find_active_grants(
                db,
                grantee_user_id=grantee_user_id,
                resource_type=ResourceType.FOLDER,
                resource_id=folder_id,
            )
        )
    return grants


def _evaluate_recipient_shares(
    db: Session,
    *,
    actor: User,
    target_file_id: uuid.UUID | None,
    ancestor_folder_ids: list[uuid.UUID],
    action: PermissionAction,
) -> tuple[bool, bool, str | None]:
    """Evaluate active recipient shares (direct or via folder inheritance).

    Returns (allowed, view_only_or_expired_denied, detail_message).
    """
    now = _utc_now()
    actor_email = normalize_email(actor.email)

    candidate_shares: list[Share] = []
    if target_file_id is not None:
        candidate_shares.extend(
            db.scalars(
                select(Share).where(
                    Share.file_id == target_file_id,
                    Share.revoked_at.is_(None),
                    Share.status == "active",
                    Share.invitation_status.in_(("active", "accepted")),
                    (Share.recipient_user_id == actor.id)
                    | (Share.recipient_email == actor_email),
                )
            )
        )
    if ancestor_folder_ids:
        candidate_shares.extend(
            db.scalars(
                select(Share).where(
                    Share.folder_id.in_(ancestor_folder_ids),
                    Share.revoked_at.is_(None),
                    Share.status == "active",
                    Share.invitation_status.in_(("active", "accepted")),
                    (Share.recipient_user_id == actor.id)
                    | (Share.recipient_email == actor_email),
                )
            )
        )

    active_shares = [
        share for share in candidate_shares if _ensure_utc(share.expires_at) > now
    ]
    if not active_shares:
        return False, False, None

    if action not in {PermissionAction.READ, PermissionAction.DOWNLOAD}:
        return False, True, f"Shared recipients cannot '{action.value}' this resource."

    saw_view_only = False
    saw_expired_session = False
    recipient_key = f"user:{actor.id}"

    for share in active_shares:
        if share.permission_mode == "view_and_download" and share.allow_download:
            return True, False, None

        # Validate per-recipient view_only session expiry if already opened.
        session = db.scalar(
            select(ShareRecipientSession).where(
                ShareRecipientSession.share_id == share.id,
                ShareRecipientSession.recipient_key == recipient_key,
            )
        )
        if session is not None and _ensure_utc(session.view_expires_at) <= now:
            saw_expired_session = True
            continue
        saw_view_only = True

    if saw_view_only:
        if action == PermissionAction.READ:
            return True, False, None
        return False, True, "View-only access does not permit downloading this file."

    if saw_expired_session:
        return False, True, "This viewing session has expired."

    return False, False, None


def authorize_file_action(
    db: Session,
    *,
    actor: User,
    file_id: uuid.UUID,
    action: PermissionAction,
    allowed_states: tuple[str, ...] = ("active",),
    ip_address: str | None = None,
) -> FileRecord:
    """Deny-by-default authorization check for all file operations."""
    verify_active_actor(actor)

    record = db.scalar(select(FileRecord).where(FileRecord.id == file_id))
    if record is None:
        record_security_event(
            db,
            user_id=actor.id,
            action=f"file_{action.value}_denied",
            outcome="denied",
            detail=f"Denied '{action.value}' on non-existent file {file_id}.",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File was not found.",
        )

    is_owner = record.owner_id == actor.id

    if not is_owner:
        ancestor_folder_ids = get_ancestor_folder_ids(db, record.folder_id)
        grants = _find_inherited_grants(
            db,
            grantee_user_id=actor.id,
            resource_type=ResourceType.FILE,
            resource_id=record.id,
            ancestor_folder_ids=ancestor_folder_ids,
        )
        permitted_actions = {grant.action for grant in grants}
        if action.value in permitted_actions:
            if record.status not in allowed_states:
                record_security_event(
                    db,
                    user_id=actor.id,
                    action=f"file_{action.value}_denied",
                    outcome="denied",
                    detail=f"Denied '{action.value}' on file {record.id} in state '{record.status}'.",
                    file_id=record.id,
                    ip_address=ip_address,
                    track_suspicious=True,
                )
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND
                    if record.status == "deleted"
                    else status.HTTP_409_CONFLICT,
                    detail="File is not available for this operation.",
                )
            return record

        share_allowed, share_denied_specific, share_detail = _evaluate_recipient_shares(
            db,
            actor=actor,
            target_file_id=record.id,
            ancestor_folder_ids=ancestor_folder_ids,
            action=action,
        )
        if share_allowed:
            if record.status not in allowed_states:
                record_security_event(
                    db,
                    user_id=actor.id,
                    action=f"file_{action.value}_denied",
                    outcome="denied",
                    detail=f"Denied '{action.value}' on shared file {record.id} in state '{record.status}'.",
                    file_id=record.id,
                    ip_address=ip_address,
                    track_suspicious=True,
                )
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND
                    if record.status == "deleted"
                    else status.HTTP_409_CONFLICT,
                    detail="File is not available for this operation.",
                )
            return record

        if grants or share_denied_specific:
            record_security_event(
                db,
                user_id=actor.id,
                action=f"file_{action.value}_denied",
                outcome="denied",
                detail=share_detail
                or f"Insufficient permission for '{action.value}' on shared file {record.id}.",
                file_id=record.id,
                ip_address=ip_address,
                track_suspicious=True,
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=share_detail
                or f"You do not have '{action.value}' permission for this file.",
            )

        record_security_event(
            db,
            user_id=actor.id,
            action=f"file_{action.value}_denied",
            outcome="denied",
            detail=f"Unauthorized '{action.value}' attempt on file {record.id}.",
            ip_address=ip_address,
            track_suspicious=True,
        )
        # Return 404 to prevent IDOR existence enumeration by unrelated users.
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File was not found.",
        )

    # Owner state validation
    if record.status not in allowed_states:
        record_security_event(
            db,
            user_id=actor.id,
            action=f"file_{action.value}_denied",
            outcome="denied",
            detail=f"Denied '{action.value}' on file {record.id} in state '{record.status}'.",
            file_id=record.id if record.status != "deleted" else None,
            ip_address=ip_address,
            track_suspicious=False,
        )
        if record.status == "deleted":
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="File was not found.",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Operation '{action.value}' cannot proceed while file is '{record.status}'.",
        )

    return record


def authorize_folder_action(
    db: Session,
    *,
    actor: User,
    folder_id: uuid.UUID,
    action: PermissionAction,
    ip_address: str | None = None,
) -> Folder:
    """Deny-by-default authorization check for all folder operations."""
    verify_active_actor(actor)

    folder = db.scalar(select(Folder).where(Folder.id == folder_id))
    if folder is None:
        record_security_event(
            db,
            user_id=actor.id,
            action=f"folder_{action.value}_denied",
            outcome="denied",
            detail=f"Denied '{action.value}' on non-existent folder {folder_id}.",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Folder was not found.",
        )

    if folder.owner_id == actor.id:
        return folder

    ancestor_folder_ids = get_ancestor_folder_ids(db, folder.id)
    grants: list[ResourcePermission] = []
    for fid in ancestor_folder_ids:
        grants.extend(
            _find_active_grants(
                db,
                grantee_user_id=actor.id,
                resource_type=ResourceType.FOLDER,
                resource_id=fid,
            )
        )
    if action.value in {grant.action for grant in grants}:
        return folder

    share_allowed, share_denied_specific, share_detail = _evaluate_recipient_shares(
        db,
        actor=actor,
        target_file_id=None,
        ancestor_folder_ids=ancestor_folder_ids,
        action=action,
    )
    if share_allowed:
        return folder

    if grants or share_denied_specific:
        record_security_event(
            db,
            user_id=actor.id,
            action=f"folder_{action.value}_denied",
            outcome="denied",
            detail=share_detail
            or f"Insufficient permission for '{action.value}' on folder {folder.id}.",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=share_detail
            or f"You do not have '{action.value}' permission for this folder.",
        )

    record_security_event(
        db,
        user_id=actor.id,
        action=f"folder_{action.value}_denied",
        outcome="denied",
        detail=f"Unauthorized '{action.value}' attempt on folder {folder.id}.",
        ip_address=ip_address,
        track_suspicious=True,
    )
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Folder was not found.",
    )


def grant_file_permission(
    db: Session,
    *,
    actor: User,
    file_id: uuid.UUID,
    grantee_email: str,
    action: PermissionAction,
    expires_at: datetime | None = None,
    ip_address: str | None = None,
) -> ResourcePermission:
    """Owner-only operation granting an explicit permission action on an active file."""
    verify_active_actor(actor)
    record = authorize_file_action(
        db,
        actor=actor,
        file_id=file_id,
        action=PermissionAction.SHARE,
        allowed_states=("active",),
        ip_address=ip_address,
    )
    if record.owner_id != actor.id:
        record_security_event(
            db,
            user_id=actor.id,
            action="permission_grant_denied",
            outcome="denied",
            detail=f"Non-owner attempted to grant permissions on file {record.id}.",
            file_id=record.id,
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the resource owner can manage permissions.",
        )

    normalized = normalize_email(grantee_email)
    grantee = db.scalar(select(User).where(User.email == normalized))
    if grantee is None or grantee.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target user account was not found.",
        )
    if grantee.id == actor.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Owner already possesses full permissions.",
        )

    existing = db.scalar(
        select(ResourcePermission).where(
            ResourcePermission.owner_id == actor.id,
            ResourcePermission.grantee_user_id == grantee.id,
            ResourcePermission.resource_type == ResourceType.FILE.value,
            ResourcePermission.resource_id == record.id,
            ResourcePermission.action == action.value,
            ResourcePermission.is_active.is_(True),
        )
    )
    if existing is not None:
        existing.expires_at = expires_at
        db.commit()
        db.refresh(existing)
        return existing

    perm = ResourcePermission(
        owner_id=actor.id,
        grantee_user_id=grantee.id,
        resource_type=ResourceType.FILE.value,
        resource_id=record.id,
        action=action.value,
        is_active=True,
        expires_at=expires_at,
    )
    db.add(perm)
    db.flush()

    record_security_event(
        db,
        user_id=actor.id,
        action="permission_granted",
        outcome="success",
        detail=f"Granted '{action.value}' on '{record.original_filename}' to {grantee.email}.",
        file_id=record.id,
        ip_address=ip_address,
    )
    return perm


def list_file_permissions(
    db: Session,
    *,
    actor: User,
    file_id: uuid.UUID,
    ip_address: str | None = None,
) -> list[ResourcePermission]:
    """List permissions on a file (owner only)."""
    record = authorize_file_action(
        db,
        actor=actor,
        file_id=file_id,
        action=PermissionAction.SHARE,
        allowed_states=("active",),
        ip_address=ip_address,
    )
    if record.owner_id != actor.id:
        record_security_event(
            db,
            user_id=actor.id,
            action="permission_list_denied",
            outcome="denied",
            detail=f"Non-owner attempted to inspect permissions on file {record.id}.",
            file_id=record.id,
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the resource owner can view permissions.",
        )
    return list(
        db.scalars(
            select(ResourcePermission).where(
                ResourcePermission.owner_id == actor.id,
                ResourcePermission.resource_type == ResourceType.FILE.value,
                ResourcePermission.resource_id == record.id,
            )
        )
    )


def revoke_permission(
    db: Session,
    *,
    actor: User,
    permission_id: uuid.UUID,
    ip_address: str | None = None,
) -> ResourcePermission:
    """Owner-only revocation of an active resource permission."""
    verify_active_actor(actor)
    perm = db.scalar(
        select(ResourcePermission).where(ResourcePermission.id == permission_id)
    )
    if perm is None or perm.owner_id != actor.id:
        record_security_event(
            db,
            user_id=actor.id,
            action="permission_revoke_denied",
            outcome="denied",
            detail=f"Unauthorized attempt to revoke permission {permission_id}.",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Permission grant was not found.",
        )

    if perm.is_active:
        perm.is_active = False
        perm.revoked_at = _utc_now()
        record_security_event(
            db,
            user_id=actor.id,
            action="permission_revoked",
            outcome="success",
            detail=f"Revoked '{perm.action}' permission on {perm.resource_type} {perm.resource_id}.",
            file_id=perm.resource_id if perm.resource_type == ResourceType.FILE.value else None,
            ip_address=ip_address,
        )
    return perm
