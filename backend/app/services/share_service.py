"""Secure file sharing, token hashing, expiry validation, and revocation service."""

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.adapters.storage import StorageAdapter
from app.core.config import Settings
from app.core.permissions import PermissionAction
from app.core.security import normalize_email
from app.models.file_record import FileRecord
from app.models.folder import Folder
from app.models.share import Share, ShareRecipientSession
from app.models.user import User
from app.schemas.files import FileRecordResponse
from app.schemas.folders import FolderSummaryResponse
from app.schemas.shares import (
    CreateShareResponse,
    OpenShareSessionResponse,
    PreviewContentResponse,
    PublicShareInfoResponse,
    SharedBreadcrumbItem,
    SharedFolderContentsResponse,
    SharedWithMeItemResponse,
    SharedWithMeListResponse,
    ShareResponse,
)
from app.services.permission_service import (
    authorize_file_action,
    authorize_folder_action,
    get_ancestor_folder_ids,
    verify_active_actor,
)
from app.services.preview_service import (
    build_preview_descriptor,
    render_fast_image_preview,
)
from app.services.security_log_service import record_security_event


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def generate_share_token() -> str:
    """Generate a cryptographically random share token."""
    return f"cv_sh_{secrets.token_urlsafe(32)}"


def hash_share_token(raw_token: str) -> str:
    """Hash a raw share token with SHA-256 before database lookup or storage."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def compute_effective_share_status(share: Share, *, now: datetime | None = None) -> str:
    """Compute effective share status dynamically from revocation and expiry timestamps."""
    current = now or _utc_now()
    if share.revoked_at is not None or share.status == "revoked":
        return "revoked"
    if _ensure_utc(share.expires_at) <= current:
        return "expired"
    return "active"


def _is_view_only_share(share: Share) -> bool:
    return share.permission_mode == "view_only"


def _effective_allow_download(share: Share) -> bool:
    return not _is_view_only_share(share)


def _resolve_viewer_key_and_label(
    requester: User | None,
    anonymous_viewer_id: str | None = None,
    ip_address: str | None = None,
) -> tuple[str, str]:
    if requester is not None:
        return f"user:{requester.id}", normalize_email(requester.email)
    seed = anonymous_viewer_id or f"ip:{ip_address or 'anonymous'}"
    return f"anon:{hash_share_token(seed)[:40]}", "Guest Viewer"


def _to_share_response(
    share: Share,
    *,
    file_record: FileRecord | None = None,
    folder_record: Folder | None = None,
) -> ShareResponse:
    if folder_record is not None or share.resource_type == "folder":
        name = folder_record.name if folder_record is not None else "Shared Folder"
        mime_type = "inode/directory"
        size = 0
        resource_status = "active" if folder_record is not None else "deleted"
        resource_type = "folder"
    else:
        assert file_record is not None
        name = file_record.original_filename
        mime_type = file_record.mime_type
        size = (
            file_record.actual_size_bytes
            if file_record.actual_size_bytes is not None
            else file_record.declared_size_bytes
        )
        resource_status = file_record.status
        resource_type = "file"

    return ShareResponse(
        id=share.id,
        file_id=share.file_id,
        folder_id=share.folder_id,
        resource_type=resource_type,
        resource_name=name,
        filename=name,
        mime_type=mime_type,
        size_bytes=size,
        file_status=resource_status,
        token_prefix=share.token_prefix,
        recipient_email=share.recipient_email,
        recipient_user_id=share.recipient_user_id,
        permission_mode=share.permission_mode or "view_and_download",
        view_duration_minutes=share.view_duration_minutes,
        invitation_status=share.invitation_status or "active",
        allow_download=_effective_allow_download(share),
        access_count=share.access_count,
        last_accessed_at=share.last_accessed_at,
        created_at=share.created_at,
        expires_at=share.expires_at,
        revoked_at=share.revoked_at,
        status=compute_effective_share_status(share),
    )


def create_share_link(
    db: Session,
    *,
    actor: User,
    file_id: uuid.UUID | None = None,
    folder_id: uuid.UUID | None = None,
    expires_in_minutes: int | None = None,
    recipient_email: str | None = None,
    permission_mode: str = "view_and_download",
    view_duration_minutes: int | None = None,
    settings: Settings | None = None,
    ip_address: str | None = None,
) -> CreateShareResponse:
    """Authorize share permission and create a hashed expiring share link for a file or folder."""
    if (file_id is None and folder_id is None) or (
        file_id is not None and folder_id is not None
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Specify either file_id or folder_id.",
        )

    record: FileRecord | None = None
    folder_record: Folder | None = None
    if file_id is not None:
        record = authorize_file_action(
            db,
            actor=actor,
            file_id=file_id,
            action=PermissionAction.SHARE,
            allowed_states=("active",),
            ip_address=ip_address,
        )
        if record.scan_status in ("pending", "scanning"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="File security scan is pending completion before sharing.",
            )
        resource_type = "file"
        resource_name = record.original_filename
    else:
        assert folder_id is not None
        folder_record = authorize_folder_action(
            db,
            actor=actor,
            folder_id=folder_id,
            action=PermissionAction.SHARE,
            ip_address=ip_address,
        )
        resource_type = "folder"
        resource_name = folder_record.name

    raw_token = generate_share_token()
    token_hash = hash_share_token(raw_token)
    now = _utc_now()
    effective_mode = (
        "view_only" if permission_mode == "view_only" else "view_and_download"
    )
    # View & Download stays active until revoked unless an explicit expiration is passed;
    # View Only allows recipients 30 days to open, triggering an independent 15m timer on first open.
    effective_link_minutes = (
        expires_in_minutes
        if expires_in_minutes is not None
        else (43200 if effective_mode == "view_only" else 5256000)
    )
    expires_at = now + timedelta(minutes=effective_link_minutes)
    clean_recipient = normalize_email(recipient_email) if recipient_email else None

    recipient_user: User | None = None
    invitation_status = "active"
    if clean_recipient is not None:
        recipient_user = db.scalar(select(User).where(User.email == clean_recipient))
        if recipient_user is None:
            invitation_status = "pending_verification"

    default_view_minutes = settings.VIEW_ONLY_SESSION_MINUTES if settings else 15
    effective_view_duration = (
        view_duration_minutes or default_view_minutes
        if effective_mode == "view_only"
        else None
    )

    share = Share(
        file_id=record.id if record is not None else None,
        folder_id=folder_record.id if folder_record is not None else None,
        resource_type=resource_type,
        owner_id=actor.id,
        token_hash=token_hash,
        token_prefix=raw_token[:12],
        expires_at=expires_at,
        recipient_email=clean_recipient,
        recipient_user_id=recipient_user.id if recipient_user is not None else None,
        permission_mode=effective_mode,
        view_duration_minutes=effective_view_duration,
        invitation_status=invitation_status,
        access_count=0,
        status="active",
    )
    db.add(share)
    db.flush()

    record_security_event(
        db,
        user_id=actor.id,
        file_id=record.id if record is not None else None,
        category="share",
        action="share_created",
        outcome="success",
        detail=(
            f"Created {effective_mode} {resource_type} share ({share.token_prefix}...) for '{resource_name}'"
            + (f" restricted to {clean_recipient}." if clean_recipient else ".")
        ),
        ip_address=ip_address,
    )
    db.refresh(share)

    return CreateShareResponse(
        share=_to_share_response(
            share, file_record=record, folder_record=folder_record
        ),
        share_token=raw_token,
        share_path=f"/share/{raw_token}",
    )


def list_user_shares(
    db: Session,
    *,
    actor: User,
) -> list[ShareResponse]:
    """List all file and folder shares created by the authenticated user."""
    verify_active_actor(actor)
    shares = list(
        db.scalars(
            select(Share)
            .where(Share.owner_id == actor.id)
            .order_by(desc(Share.created_at))
        )
    )
    results: list[ShareResponse] = []
    for share in shares:
        file_rec = db.get(FileRecord, share.file_id) if share.file_id else None
        folder_rec = db.get(Folder, share.folder_id) if share.folder_id else None
        if share.resource_type == "file" and file_rec is None:
            continue
        results.append(
            _to_share_response(share, file_record=file_rec, folder_record=folder_rec)
        )
    return results


def get_owned_share_detail(
    db: Session,
    *,
    actor: User,
    share_id: uuid.UUID,
    ip_address: str | None = None,
) -> ShareResponse:
    """Retrieve a single share record owned by actor."""
    verify_active_actor(actor)
    share = db.get(Share, share_id)
    if share is None or share.owner_id != actor.id:
        record_security_event(
            db,
            user_id=actor.id,
            category="share",
            action="share_read_denied",
            outcome="denied",
            detail=f"Unauthorized access attempt on share {share_id}.",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share link was not found.",
        )

    file_rec = db.get(FileRecord, share.file_id) if share.file_id else None
    folder_rec = db.get(Folder, share.folder_id) if share.folder_id else None
    if share.resource_type == "file" and file_rec is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share link was not found.",
        )
    return _to_share_response(share, file_record=file_rec, folder_record=folder_rec)


def revoke_share_link(
    db: Session,
    *,
    actor: User,
    share_id: uuid.UUID,
    ip_address: str | None = None,
) -> Share:
    """Immediately revoke a share link owned by actor."""
    verify_active_actor(actor)
    share = db.scalar(select(Share).where(Share.id == share_id))
    if share is None or share.owner_id != actor.id:
        record_security_event(
            db,
            user_id=actor.id,
            category="share",
            action="share_revoke_denied",
            outcome="denied",
            detail=f"Unauthorized attempt to revoke share {share_id}.",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share link was not found.",
        )

    if share.revoked_at is None:
        now = _utc_now()
        share.revoked_at = now
        share.status = "revoked"
        record_security_event(
            db,
            user_id=actor.id,
            file_id=share.file_id,
            category="revoke",
            action="share_revoked",
            outcome="success",
            detail=f"Revoked share link ({share.token_prefix}...).",
            ip_address=ip_address,
        )
        db.refresh(share)

    return share


def _validate_share_state_and_recipient(
    db: Session,
    *,
    share: Share | None,
    requester: User | None,
    ip_address: str | None = None,
    require_activated: bool = True,
) -> tuple[Share, FileRecord | None, Folder | None]:
    """Validate share lifecycle, target availability, and recipient authorization."""
    if share is None:
        record_security_event(
            None,
            user_id=requester.id if requester else None,
            category="share",
            action="public_share_invalid_token",
            outcome="denied",
            detail="Attempted access with invalid share reference.",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share link is invalid or does not exist.",
        )

    now = _utc_now()

    if share.revoked_at is not None or share.status == "revoked":
        record_security_event(
            db,
            user_id=share.owner_id,
            file_id=share.file_id,
            category="share",
            action="public_share_revoked_denied",
            outcome="denied",
            detail=f"Blocked access to revoked share ({share.token_prefix}...).",
            ip_address=ip_address,
        )
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="This share link has been revoked.",
        )

    if _ensure_utc(share.expires_at) <= now:
        if share.status == "active":
            share.status = "expired"
        record_security_event(
            db,
            user_id=share.owner_id,
            file_id=share.file_id,
            category="share",
            action="public_share_expired_denied",
            outcome="denied",
            detail=f"Blocked access to expired share ({share.token_prefix}...).",
            ip_address=ip_address,
        )
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="This share link has expired.",
        )

    file_record: FileRecord | None = None
    folder_record: Folder | None = None
    if share.resource_type == "folder":
        folder_record = db.get(Folder, share.folder_id) if share.folder_id else None
        if folder_record is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="The shared folder is no longer available.",
            )
    else:
        file_record = db.get(FileRecord, share.file_id) if share.file_id else None
        if file_record is not None and (
            file_record.status == "quarantined" or file_record.scan_status == "infected"
        ):
            record_security_event(
                db,
                user_id=share.owner_id,
                file_id=file_record.id,
                category="share",
                action="public_share_quarantined_denied",
                outcome="denied",
                detail=f"Blocked access to quarantined shared file ({share.token_prefix}...).",
                ip_address=ip_address,
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This file has been quarantined by security scanning and cannot be accessed.",
            )

        if file_record is not None and (
            file_record.status == "active"
            and file_record.scan_status in ("pending", "scanning")
        ):
            record_security_event(
                db,
                user_id=share.owner_id,
                file_id=file_record.id,
                category="share",
                action="public_share_scan_pending_denied",
                outcome="denied",
                detail=f"Blocked public access while security scan is pending ({share.token_prefix}...).",
                ip_address=ip_address,
            )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="File security scan is pending completion. Try again shortly.",
            )

        if file_record is None or file_record.status != "active":
            record_security_event(
                db,
                user_id=share.owner_id,
                category="share",
                action="public_share_file_unavailable",
                outcome="denied",
                detail=f"Share ({share.token_prefix}...) target file is unavailable.",
                ip_address=ip_address,
            )
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="The shared file is no longer available.",
            )

    if share.recipient_email is not None:
        if requester is None:
            record_security_event(
                db,
                user_id=share.owner_id,
                file_id=file_record.id if file_record else None,
                category="share",
                action="public_share_recipient_auth_required",
                outcome="denied",
                detail=f"Unauthenticated access blocked for recipient-restricted share ({share.token_prefix}...).",
                ip_address=ip_address,
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required to access this recipient-restricted share.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        verify_active_actor(requester)
        if normalize_email(requester.email) != share.recipient_email:
            record_security_event(
                db,
                user_id=requester.id,
                file_id=file_record.id if file_record else None,
                category="share",
                action="public_share_recipient_mismatch",
                outcome="denied",
                detail=f"Unauthorized recipient attempted to access share ({share.token_prefix}...).",
                ip_address=ip_address,
                track_suspicious=True,
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This share link is restricted to a different recipient.",
            )
        if share.recipient_user_id is None:
            share.recipient_user_id = requester.id
        if share.invitation_status == "pending_verification":
            if requester.email_verified:
                share.invitation_status = "active"
            elif require_activated:
                record_security_event(
                    db,
                    user_id=requester.id,
                    file_id=file_record.id if file_record else None,
                    category="share",
                    action="share_pending_verification_denied",
                    outcome="denied",
                    detail=f"Unverified recipient blocked on pending share ({share.token_prefix}...).",
                    ip_address=ip_address,
                )
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Please verify your email address before opening this invitation.",
                )

    return share, file_record, folder_record


def validate_public_share_access(
    db: Session,
    *,
    raw_token: str,
    requester: User | None,
    ip_address: str | None = None,
) -> tuple[Share, FileRecord]:
    """Validate token hash, revocation, expiry, file status, and recipient restriction."""
    token_hash = hash_share_token(raw_token)
    share = db.scalar(select(Share).where(Share.token_hash == token_hash))
    validated_share, file_record, _ = _validate_share_state_and_recipient(
        db,
        share=share,
        requester=requester,
        ip_address=ip_address,
        require_activated=True,
    )
    if file_record is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This share targets a folder. Open folder contents instead.",
        )
    return validated_share, file_record


def _inspect_recipient_view_session(
    db: Session,
    *,
    share: Share,
    viewer_key: str,
) -> tuple[ShareRecipientSession | None, int | None, bool]:
    """Inspect existing per-recipient viewing session without prematurely starting it."""
    if not _is_view_only_share(share):
        return None, None, False
    session = db.scalar(
        select(ShareRecipientSession).where(
            ShareRecipientSession.share_id == share.id,
            ShareRecipientSession.recipient_key == viewer_key,
        )
    )
    if session is None:
        return None, None, False
    now = _utc_now()
    view_exp = _ensure_utc(session.view_expires_at)
    remaining = int((view_exp - now).total_seconds())
    if remaining <= 0:
        return session, 0, True
    return session, remaining, False


def _ensure_open_recipient_view_session(
    db: Session,
    *,
    share: Share,
    requester: User | None,
    viewer_key: str,
    ip_address: str | None = None,
) -> tuple[ShareRecipientSession | None, int | None]:
    """Start or resume per-recipient 15-minute viewing timer and enforce expiry on backend."""
    if not _is_view_only_share(share):
        return None, None

    now = _utc_now()
    session = db.scalar(
        select(ShareRecipientSession).where(
            ShareRecipientSession.share_id == share.id,
            ShareRecipientSession.recipient_key == viewer_key,
        )
    )
    if session is not None:
        view_exp = _ensure_utc(session.view_expires_at)
        if view_exp <= now:
            record_security_event(
                db,
                user_id=requester.id if requester else share.owner_id,
                file_id=share.file_id,
                category="share",
                action="share_viewing_session_expired",
                outcome="denied",
                detail=f"Blocked view-only access after viewing session expired ({share.token_prefix}...).",
                ip_address=ip_address,
            )
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail="This viewing session has expired.",
            )
        session.last_accessed_at = now
        session.access_count += 1
        remaining = max(1, int((view_exp - now).total_seconds()))
        return session, remaining

    duration_minutes = share.view_duration_minutes or 15
    hard_expiry = _ensure_utc(share.expires_at)
    computed_view_expiry = min(now + timedelta(minutes=duration_minutes), hard_expiry)
    if computed_view_expiry <= now:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="This viewing session has expired.",
        )

    session = ShareRecipientSession(
        share_id=share.id,
        recipient_key=viewer_key,
        recipient_user_id=requester.id if requester else None,
        recipient_email=normalize_email(requester.email) if requester else None,
        first_opened_at=now,
        view_expires_at=computed_view_expiry,
        last_accessed_at=now,
        access_count=1,
    )
    db.add(session)
    share.access_count += 1
    share.last_accessed_at = now
    if requester is not None and share.invitation_status == "active":
        share.invitation_status = "accepted"
    db.flush()

    record_security_event(
        db,
        user_id=requester.id if requester else share.owner_id,
        file_id=share.file_id,
        category="share",
        action="share_viewing_session_started",
        outcome="success",
        detail=f"Started {duration_minutes}-minute View Only session ({share.token_prefix}...).",
        ip_address=ip_address,
    )
    remaining = max(1, int((computed_view_expiry - now).total_seconds()))
    return session, remaining


def _resolve_target_file_inside_share(
    db: Session,
    *,
    share: Share,
    target_file_id: uuid.UUID | None = None,
) -> FileRecord:
    """Resolve the active file targeted by either a file share or a scoped shared folder."""
    if share.resource_type == "file":
        if target_file_id is not None and target_file_id != share.file_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="File was not found inside this share.",
            )
        record = db.get(FileRecord, share.file_id) if share.file_id else None
    else:
        if target_file_id is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="file_id is required when accessing a file inside a shared folder.",
            )
        record = db.get(FileRecord, target_file_id)
        if record is not None:
            ancestors = get_ancestor_folder_ids(db, record.folder_id)
            if share.folder_id not in ancestors:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="File was not found inside this shared folder.",
                )

    if record is None or record.status != "active":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shared file is no longer available.",
        )
    if record.scan_status == "infected":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This file has been quarantined by security scanning.",
        )
    if record.scan_status in ("pending", "scanning"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="File security scan is pending completion.",
        )
    return record


def get_public_share_info(
    db: Session,
    *,
    raw_token: str,
    requester: User | None,
    anonymous_viewer_id: str | None = None,
    ip_address: str | None = None,
) -> PublicShareInfoResponse:
    """Validate public share token and return safe file or folder metadata."""
    token_hash = hash_share_token(raw_token)
    raw_share = db.scalar(select(Share).where(Share.token_hash == token_hash))
    share, file_record, folder_record = _validate_share_state_and_recipient(
        db,
        share=raw_share,
        requester=requester,
        ip_address=ip_address,
        require_activated=False,
    )
    owner = db.get(User, share.owner_id)
    viewer_key, _ = _resolve_viewer_key_and_label(
        requester, anonymous_viewer_id=anonymous_viewer_id, ip_address=ip_address
    )
    view_session, _, session_expired = _inspect_recipient_view_session(
        db, share=share, viewer_key=viewer_key
    )

    if folder_record is not None:
        filename = folder_record.name
        mime_type = "inode/directory"
        size = 0
    else:
        assert file_record is not None
        filename = file_record.original_filename
        mime_type = file_record.mime_type
        size = (
            file_record.actual_size_bytes
            if file_record.actual_size_bytes is not None
            else file_record.declared_size_bytes
        )

    return PublicShareInfoResponse(
        share_id=share.id,
        file_id=share.file_id,
        folder_id=share.folder_id,
        resource_type=share.resource_type or "file",
        filename=filename,
        mime_type=mime_type,
        size_bytes=size,
        permission_mode=share.permission_mode or "view_and_download",
        allow_download=_effective_allow_download(share),
        requires_authentication=share.recipient_email is not None,
        invitation_status=share.invitation_status or "active",
        owner_name=owner.full_name if owner else None,
        owner_email=owner.email if owner else None,
        expires_at=share.expires_at,
        view_duration_minutes=share.view_duration_minutes,
        first_opened_at=view_session.first_opened_at if view_session else None,
        view_expires_at=view_session.view_expires_at if view_session else None,
        viewer_session_expired=session_expired,
        status=compute_effective_share_status(share),
        recipient_restricted=share.recipient_email is not None,
        access_count=share.access_count,
    )


def list_shared_with_me(
    db: Session,
    *,
    actor: User,
) -> SharedWithMeListResponse:
    """Return active incoming shares and pending-verification invitations for actor."""
    verify_active_actor(actor)
    now = _utc_now()
    actor_email = normalize_email(actor.email)

    candidate_shares = list(
        db.scalars(
            select(Share)
            .where(
                Share.owner_id != actor.id,
                Share.revoked_at.is_(None),
                Share.status != "revoked",
                (Share.recipient_user_id == actor.id)
                | (Share.recipient_email == actor_email),
            )
            .order_by(desc(Share.created_at))
        )
    )

    items: list[SharedWithMeItemResponse] = []
    pending_invitations: list[SharedWithMeItemResponse] = []
    viewer_key = f"user:{actor.id}"

    for share in candidate_shares:
        if _ensure_utc(share.expires_at) <= now:
            continue
        if share.recipient_user_id is None and share.recipient_email == actor_email:
            share.recipient_user_id = actor.id
        if share.invitation_status == "pending_verification" and actor.email_verified:
            share.invitation_status = "active"

        owner = db.get(User, share.owner_id)
        if owner is None:
            continue

        if share.resource_type == "folder":
            folder_rec = db.get(Folder, share.folder_id) if share.folder_id else None
            if folder_rec is None:
                continue
            resource_name = folder_rec.name
            mime_type = "inode/directory"
            size_bytes = 0
        else:
            file_rec = db.get(FileRecord, share.file_id) if share.file_id else None
            if file_rec is None or file_rec.status != "active":
                continue
            resource_name = file_rec.original_filename
            mime_type = file_rec.mime_type
            size_bytes = (
                file_rec.actual_size_bytes
                if file_rec.actual_size_bytes is not None
                else file_rec.declared_size_bytes
            )

        view_session, _, session_expired = _inspect_recipient_view_session(
            db, share=share, viewer_key=viewer_key
        )

        entry = SharedWithMeItemResponse(
            share_id=share.id,
            resource_type=share.resource_type or "file",
            file_id=share.file_id,
            folder_id=share.folder_id,
            resource_name=resource_name,
            mime_type=mime_type,
            size_bytes=size_bytes,
            owner_id=owner.id,
            owner_name=owner.full_name,
            owner_email=owner.email,
            permission_mode=share.permission_mode or "view_and_download",
            allow_download=_effective_allow_download(share),
            invitation_status=share.invitation_status or "active",
            status=compute_effective_share_status(share, now=now),
            expires_at=share.expires_at,
            view_duration_minutes=share.view_duration_minutes,
            first_opened_at=view_session.first_opened_at if view_session else None,
            view_expires_at=view_session.view_expires_at if view_session else None,
            viewer_session_expired=session_expired,
            created_at=share.created_at,
        )
        if share.invitation_status == "pending_verification":
            pending_invitations.append(entry)
        else:
            items.append(entry)

    db.commit()
    return SharedWithMeListResponse(
        items=items,
        pending_invitations=pending_invitations,
        total=len(items),
        pending_total=len(pending_invitations),
    )


def _get_validated_share_by_id_or_token(
    db: Session,
    *,
    share_id: uuid.UUID | None = None,
    raw_token: str | None = None,
    requester: User | None,
    ip_address: str | None = None,
) -> Share:
    if share_id is not None:
        assert requester is not None
        verify_active_actor(requester)
        share = db.get(Share, share_id)
        actor_email = normalize_email(requester.email)
        if share is None or (
            share.owner_id != requester.id
            and share.recipient_user_id != requester.id
            and share.recipient_email != actor_email
        ):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Shared item was not found.",
            )
    else:
        assert raw_token is not None
        share = db.scalar(
            select(Share).where(Share.token_hash == hash_share_token(raw_token))
        )

    validated_share, _, _ = _validate_share_state_and_recipient(
        db,
        share=share,
        requester=requester,
        ip_address=ip_address,
        require_activated=True,
    )
    return validated_share


def open_share_session(
    db: Session,
    *,
    share_id: uuid.UUID | None = None,
    raw_token: str | None = None,
    requester: User | None,
    anonymous_viewer_id: str | None = None,
    ip_address: str | None = None,
) -> OpenShareSessionResponse:
    """Open a share session, starting the per-recipient 15-minute clock on first View Only open."""
    share = _get_validated_share_by_id_or_token(
        db,
        share_id=share_id,
        raw_token=raw_token,
        requester=requester,
        ip_address=ip_address,
    )
    viewer_key, viewer_label = _resolve_viewer_key_and_label(
        requester, anonymous_viewer_id=anonymous_viewer_id, ip_address=ip_address
    )
    view_session, remaining = _ensure_open_recipient_view_session(
        db,
        share=share,
        requester=requester,
        viewer_key=viewer_key,
        ip_address=ip_address,
    )
    if requester is not None and share.invitation_status == "active":
        share.invitation_status = "accepted"
    db.commit()

    return OpenShareSessionResponse(
        share_id=share.id,
        permission_mode=share.permission_mode or "view_and_download",
        allow_download=_effective_allow_download(share),
        first_opened_at=view_session.first_opened_at if view_session else None,
        view_expires_at=view_session.view_expires_at if view_session else None,
        remaining_seconds=remaining,
        share_expires_at=share.expires_at,
        viewer_label=viewer_label,
    )


def get_shared_folder_contents(
    db: Session,
    *,
    share_id: uuid.UUID | None = None,
    raw_token: str | None = None,
    sub_folder_id: uuid.UUID | None = None,
    requester: User | None,
    anonymous_viewer_id: str | None = None,
    ip_address: str | None = None,
) -> SharedFolderContentsResponse:
    """List subfolders and active files strictly scoped inside a shared folder tree."""
    from app.services.file_service import to_file_response
    from app.services.folder_service import to_folder_summary

    share = _get_validated_share_by_id_or_token(
        db,
        share_id=share_id,
        raw_token=raw_token,
        requester=requester,
        ip_address=ip_address,
    )
    if share.resource_type != "folder" or share.folder_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This share does not point to a folder.",
        )

    viewer_key, _ = _resolve_viewer_key_and_label(
        requester, anonymous_viewer_id=anonymous_viewer_id, ip_address=ip_address
    )
    view_session, remaining = _ensure_open_recipient_view_session(
        db,
        share=share,
        requester=requester,
        viewer_key=viewer_key,
        ip_address=ip_address,
    )

    root_folder = db.get(Folder, share.folder_id)
    if root_folder is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shared folder no longer exists.",
        )

    target_folder_id = sub_folder_id or root_folder.id
    ancestors = get_ancestor_folder_ids(db, target_folder_id)
    if root_folder.id not in ancestors:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subfolder is outside the shared folder scope.",
        )

    current_folder = db.get(Folder, target_folder_id)
    if current_folder is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Folder not found.",
        )

    breadcrumbs: list[SharedBreadcrumbItem] = []
    for fid in reversed(ancestors):
        if fid == root_folder.id or root_folder.id in get_ancestor_folder_ids(db, fid):
            node = db.get(Folder, fid)
            if node is not None:
                breadcrumbs.append(SharedBreadcrumbItem(id=node.id, name=node.name))

    subfolders = list(
        db.scalars(
            select(Folder)
            .where(
                Folder.owner_id == root_folder.owner_id,
                Folder.parent_id == current_folder.id,
            )
            .order_by(Folder.name.asc())
        )
    )
    files = list(
        db.scalars(
            select(FileRecord)
            .where(
                FileRecord.owner_id == root_folder.owner_id,
                FileRecord.folder_id == current_folder.id,
                FileRecord.status == "active",
            )
            .order_by(desc(FileRecord.created_at))
        )
    )

    response = SharedFolderContentsResponse(
        share_id=share.id,
        root_folder_id=root_folder.id,
        current_folder_id=current_folder.id,
        current_folder_name=current_folder.name,
        permission_mode=share.permission_mode or "view_and_download",
        allow_download=_effective_allow_download(share),
        first_opened_at=view_session.first_opened_at if view_session else None,
        view_expires_at=view_session.view_expires_at if view_session else None,
        remaining_seconds=remaining,
        breadcrumbs=breadcrumbs,
        subfolders=[
            to_folder_summary(db, user_id=root_folder.owner_id, folder=sf)
            for sf in subfolders
        ],
        files=[to_file_response(f) for f in files],
    )
    db.commit()
    return response


def get_shared_preview_descriptor(
    db: Session,
    *,
    storage: StorageAdapter,
    share_id: uuid.UUID | None = None,
    raw_token: str | None = None,
    file_id: uuid.UUID | None = None,
    requester: User | None,
    anonymous_viewer_id: str | None = None,
    ip_address: str | None = None,
) -> PreviewContentResponse:
    """Validate share & per-recipient timer and return watermarked preview descriptor."""
    share = _get_validated_share_by_id_or_token(
        db,
        share_id=share_id,
        raw_token=raw_token,
        requester=requester,
        ip_address=ip_address,
    )
    viewer_key, viewer_label = _resolve_viewer_key_and_label(
        requester, anonymous_viewer_id=anonymous_viewer_id, ip_address=ip_address
    )
    view_session, remaining = _ensure_open_recipient_view_session(
        db,
        share=share,
        requester=requester,
        viewer_key=viewer_key,
        ip_address=ip_address,
    )
    file_record = _resolve_target_file_inside_share(
        db, share=share, target_file_id=file_id
    )
    descriptor = build_preview_descriptor(
        storage=storage,
        record=file_record,
        viewer_label=viewer_label,
    )
    record_security_event(
        db,
        user_id=requester.id if requester else share.owner_id,
        file_id=file_record.id,
        category="share",
        action="share_preview_opened",
        outcome="success",
        detail=f"Opened protected preview '{file_record.original_filename}' ({share.token_prefix}...).",
        ip_address=ip_address,
    )
    return PreviewContentResponse(
        kind=descriptor.kind,
        filename=descriptor.filename,
        mime_type=descriptor.mime_type,
        size_bytes=descriptor.size_bytes,
        permission_mode=share.permission_mode or "view_and_download",
        watermark_text=descriptor.watermark_text,
        supports_inline_stream=descriptor.supports_inline_stream,
        first_opened_at=view_session.first_opened_at if view_session else None,
        view_expires_at=view_session.view_expires_at if view_session else None,
        remaining_seconds=remaining,
        text_content=descriptor.text_content,
        sections=descriptor.sections,
        unsupported_reason=descriptor.unsupported_reason,
    )


def prepare_shared_preview_stream(
    db: Session,
    *,
    storage: StorageAdapter,
    share_id: uuid.UUID | None = None,
    raw_token: str | None = None,
    file_id: uuid.UUID | None = None,
    requester: User | None,
    anonymous_viewer_id: str | None = None,
    ip_address: str | None = None,
) -> tuple[FileRecord, str, bytes | None]:
    """Validate View-Only session/permissions and return (file_record, media_type, optional_watermarked_bytes)."""
    share = _get_validated_share_by_id_or_token(
        db,
        share_id=share_id,
        raw_token=raw_token,
        requester=requester,
        ip_address=ip_address,
    )
    viewer_key, viewer_label = _resolve_viewer_key_and_label(
        requester, anonymous_viewer_id=anonymous_viewer_id, ip_address=ip_address
    )
    _ensure_open_recipient_view_session(
        db,
        share=share,
        requester=requester,
        viewer_key=viewer_key,
        ip_address=ip_address,
    )
    file_record = _resolve_target_file_inside_share(
        db, share=share, target_file_id=file_id
    )
    descriptor = build_preview_descriptor(
        storage=storage,
        record=file_record,
        viewer_label=viewer_label,
    )
    if descriptor.kind == "image":
        fast_bytes, fast_mime = render_fast_image_preview(
            storage=storage,
            record=file_record,
            watermark_text=descriptor.watermark_text,
            apply_watermark=_is_view_only_share(share),
        )
        db.commit()
        return file_record, fast_mime, fast_bytes
    if not descriptor.supports_inline_stream:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Inline binary stream is not supported for this file type.",
        )
    if not storage.object_exists(file_record.object_key):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shared object is unavailable in private storage.",
        )
    db.commit()
    return file_record, descriptor.mime_type, None


def prepare_recipient_share_download(
    db: Session,
    *,
    storage: StorageAdapter,
    share_id: uuid.UUID,
    file_id: uuid.UUID | None = None,
    requester: User,
    ip_address: str | None = None,
) -> tuple[Share, FileRecord]:
    """Authorize recipient download by share_id and enforce View-Only 403 restriction."""
    share = _get_validated_share_by_id_or_token(
        db,
        share_id=share_id,
        raw_token=None,
        requester=requester,
        ip_address=ip_address,
    )
    file_record = _resolve_target_file_inside_share(
        db, share=share, target_file_id=file_id
    )
    if _is_view_only_share(share):
        record_security_event(
            db,
            user_id=requester.id,
            file_id=file_record.id,
            category="share",
            action="share_download_denied_view_only",
            outcome="denied",
            detail=f"Blocked raw download attempt on View Only share ({share.token_prefix}...).",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Downloads are disabled for View Only shares.",
        )
    if not storage.object_exists(file_record.object_key):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shared object is unavailable in private storage.",
        )
    now = _utc_now()
    share.access_count += 1
    share.last_accessed_at = now
    record_security_event(
        db,
        user_id=requester.id,
        file_id=file_record.id,
        category="share",
        action="share_downloaded",
        outcome="success",
        detail=f"Served shared download '{file_record.original_filename}' via ({share.token_prefix}...).",
        ip_address=ip_address,
    )
    db.refresh(share)
    return share, file_record


def prepare_public_share_download(
    db: Session,
    *,
    storage: StorageAdapter,
    raw_token: str,
    requester: User | None,
    file_id: uuid.UUID | None = None,
    ip_address: str | None = None,
) -> tuple[Share, FileRecord]:
    """Validate share at download time, block View Only downloads, verify object, and record access."""
    share = _get_validated_share_by_id_or_token(
        db,
        share_id=None,
        raw_token=raw_token,
        requester=requester,
        ip_address=ip_address,
    )
    file_record = _resolve_target_file_inside_share(
        db, share=share, target_file_id=file_id
    )
    if _is_view_only_share(share):
        record_security_event(
            db,
            user_id=requester.id if requester else share.owner_id,
            file_id=file_record.id,
            category="share",
            action="share_download_denied_view_only",
            outcome="denied",
            detail=f"Blocked public download attempt on View Only share ({share.token_prefix}...).",
            ip_address=ip_address,
            track_suspicious=True,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Downloads are disabled for View Only shares.",
        )

    if not storage.object_exists(file_record.object_key):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shared object is unavailable in private storage.",
        )

    now = _utc_now()
    share.access_count += 1
    share.last_accessed_at = now

    record_security_event(
        db,
        user_id=share.owner_id,
        file_id=file_record.id,
        category="share",
        action="share_downloaded",
        outcome="success",
        detail=f"Served shared download '{file_record.original_filename}' via ({share.token_prefix}...).",
        ip_address=ip_address,
    )
    db.refresh(share)
    return share, file_record
