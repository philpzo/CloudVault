"""Background worker status and maintenance job endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.adapters.storage import StorageAdapter
from app.api.deps import get_current_user, get_storage_adapter
from app.core.config import Settings, get_settings
from app.database.session import get_db
from app.models.user import User
from app.schemas.jobs import MaintenanceRunResponse, WorkerStatusResponse
from app.services.file_service import reconcile_user_storage_consistency
from app.services.malware_service import detect_clamav_availability
from app.services.permission_service import verify_active_actor
from app.services.processing_service import cleanup_expired_shares_batch
from app.workers.celery_app import celery_app

router = APIRouter(prefix="/jobs", tags=["Background Jobs"])


@router.get(
    "/worker-status",
    response_model=WorkerStatusResponse,
    summary="Inspect Celery worker and ClamAV malware scanner readiness",
)
async def get_worker_status(
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> WorkerStatusResponse:
    """Return real reachability of Celery workers and ClamAV without faking readiness."""
    verify_active_actor(current_user)
    clam_info = detect_clamav_availability(settings)

    workers: list[str] = []
    try:
        ping_reply = celery_app.control.ping(timeout=0.3)
        if isinstance(ping_reply, list):
            for entry in ping_reply:
                if isinstance(entry, dict):
                    workers.extend(str(k) for k in entry.keys())
    except Exception:
        workers = []

    return WorkerStatusResponse(
        celery_broker_configured=bool(settings.CELERY_BROKER_URL or settings.REDIS_URL),
        celery_worker_online=len(workers) > 0,
        celery_workers=workers,
        clamav_enabled=bool(clam_info["enabled"]),
        clamav_installed=bool(clam_info["installed"]),
        clamav_reachable=bool(clam_info["reachable"]),
        clamav_mode=str(clam_info["mode"]),
        clamav_detail=str(clam_info["detail"]),
    )


@router.post(
    "/maintenance/run",
    response_model=MaintenanceRunResponse,
    summary="Run storage reconciliation and expired share cleanup for current workspace",
)
async def run_maintenance(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage_adapter),
) -> MaintenanceRunResponse:
    """Reconcile the user's storage quota/pending uploads and mark expired shares."""
    verify_active_actor(current_user)
    rec = reconcile_user_storage_consistency(
        db=db,
        storage=storage,
        user_id=current_user.id,
    )
    share_res = cleanup_expired_shares_batch(db)
    return MaintenanceRunResponse(
        reconciled_used_bytes=rec.recalculated_used_bytes,
        cleaned_pending_uploads=rec.cleaned_pending,
        missing_objects_marked=rec.missing_objects_marked,
        expired_shares_marked=share_res["expired_marked"],
    )
