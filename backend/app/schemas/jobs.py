"""Pydantic schemas for Celery worker health, job triggers, and maintenance tasks."""

from pydantic import BaseModel


class WorkerStatusResponse(BaseModel):
    """Availability report for Celery broker/workers and ClamAV malware scanner."""

    celery_broker_configured: bool
    celery_worker_online: bool
    celery_workers: list[str]
    clamav_enabled: bool
    clamav_installed: bool
    clamav_reachable: bool
    clamav_mode: str
    clamav_detail: str


class MaintenanceRunResponse(BaseModel):
    """Results from triggering maintenance jobs."""

    reconciled_used_bytes: int
    cleaned_pending_uploads: int
    missing_objects_marked: int
    expired_shares_marked: int
