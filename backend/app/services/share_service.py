"""Secure file sharing, token hashing, expiry validation, and revocation service."""

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.adapters.storage import StorageAdapter
from app.core.permissions import PermissionAction
from app.core.security import normalize_email
from app.models.file_record import FileRecord
from app.models.share import Share
from app.models.user import User
from app.schemas.shares import (
    CreateShareResponse,
    PublicShareInfoResponse,
    ShareResponse,
)
from app.services.permission_service import authorize_file_action, verify_active_actor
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


def _to_share_response(share: Share, file_record: FileRecord) -> ShareResponse:
    size = (
        file_record.actual_size_bytes
        if file_record.actual_size_bytes is not None
        else file_record.declared_size_bytes
    )
    return ShareResponse(
        id=share.id,
        file_id=share.file_id,
        filename=file_record.original_filename,
        mime_type=file_record.mime_type,
        size_bytes=size,
        file_status=file_record.status,
        token_prefix=share.token_prefix,
        recipient_email=share.recipient_email,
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
    file_id: uuid.UUID,
    expires_in_minutes: int,
    recipient_email: str | None = None,
    ip_address: str | None = None,
) -> CreateShareResponse:
    """Authorize share permission and create a hashed expiring share link."""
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

    raw_token = generate_share_token()
    token_hash = hash_share_token(raw_token)
    now = _utc_now()
    expires_at = now + timedelta(minutes=expires_in_minutes)
    clean_recipient = normalize_email(recipient_email) if recipient_email else None

    share = Share(
        file_id=record.id,
        owner_id=actor.id,
        token_hash=token_hash,
        token_prefix=raw_token[:12],
        expires_at=expires_at,
        recipient_email=clean_recipient,
        access_count=0,
        status="active",
    )
    db.add(share)
    db.flush()

    record_security_event(
        db,
        user_id=actor.id,
        file_id=record.id,
        category="share",
        action="share_created",
        outcome="success",
        detail=(
            f"Created share link ({share.token_prefix}...) for '{record.original_filename}'"
            + (f" restricted to {clean_recipient}." if clean_recipient else ".")
        ),
        ip_address=ip_address,
    )
    db.refresh(share)

    return CreateShareResponse(
        share=_to_share_response(share, record),
        share_token=raw_token,
        share_path=f"/share/{raw_token}",
    )


def list_user_shares(
    db: Session,
    *,
    actor: User,
) -> list[ShareResponse]:
    """List all shares created by the authenticated user."""
    verify_active_actor(actor)
    rows = db.execute(
        select(Share, FileRecord)
        .join(FileRecord, Share.file_id == FileRecord.id)
        .where(Share.owner_id == actor.id)
        .order_by(desc(Share.created_at))
    ).all()
    return [_to_share_response(share, file_rec) for share, file_rec in rows]


def get_owned_share_detail(
    db: Session,
    *,
    actor: User,
    share_id: uuid.UUID,
    ip_address: str | None = None,
) -> ShareResponse:
    """Retrieve a single share record owned by actor."""
    verify_active_actor(actor)
    row = db.execute(
        select(Share, FileRecord)
        .join(FileRecord, Share.file_id == FileRecord.id)
        .where(Share.id == share_id)
    ).first()

    if row is None or row[0].owner_id != actor.id:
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

    share, file_rec = row
    return _to_share_response(share, file_rec)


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

    if share is None:
        record_security_event(
            None,
            user_id=requester.id if requester else None,
            category="share",
            action="public_share_invalid_token",
            outcome="denied",
            detail="Attempted access with invalid public share token.",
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

    file_record = db.scalar(select(FileRecord).where(FileRecord.id == share.file_id))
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
                file_id=file_record.id,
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
        if normalize_email(requester.email) != share.recipient_email:
            record_security_event(
                db,
                user_id=requester.id,
                file_id=file_record.id,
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

    return share, file_record


def get_public_share_info(
    db: Session,
    *,
    raw_token: str,
    requester: User | None,
    ip_address: str | None = None,
) -> PublicShareInfoResponse:
    """Validate public share token and return safe file metadata."""
    share, file_record = validate_public_share_access(
        db,
        raw_token=raw_token,
        requester=requester,
        ip_address=ip_address,
    )
    size = (
        file_record.actual_size_bytes
        if file_record.actual_size_bytes is not None
        else file_record.declared_size_bytes
    )
    return PublicShareInfoResponse(
        share_id=share.id,
        filename=file_record.original_filename,
        mime_type=file_record.mime_type,
        size_bytes=size,
        expires_at=share.expires_at,
        recipient_restricted=share.recipient_email is not None,
        access_count=share.access_count,
    )


def prepare_public_share_download(
    db: Session,
    *,
    storage: StorageAdapter,
    raw_token: str,
    requester: User | None,
    ip_address: str | None = None,
) -> tuple[Share, FileRecord]:
    """Validate share at download time, verify object in MinIO, and record access."""
    share, file_record = validate_public_share_access(
        db,
        raw_token=raw_token,
        requester=requester,
        ip_address=ip_address,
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
