"""Celery background tasks, retry policies, and fail-safe dispatch helpers."""

import logging
import uuid

from celery.exceptions import MaxRetriesExceededError
from sqlalchemy.exc import SQLAlchemyError

from app.adapters.storage import (
    StorageAdapter,
    StorageAdapterError,
    get_storage_adapter_for_settings,
)
from app.core.config import Settings, get_settings
from app.database.session import get_session_factory
from app.models.file_record import FileRecord
from app.services.processing_service import (
    cleanup_all_incomplete_uploads,
    cleanup_expired_shares_batch,
    inspect_and_process_file,
    mark_file_processing_failed,
    reconcile_all_users_storage,
)
from app.services.security_log_service import record_security_event
from app.workers.celery_app import _ssl_options_for_url, celery_app

logger = logging.getLogger("cloudvault.workers")


def get_worker_storage_adapter() -> StorageAdapter:
    """Resolve storage adapter for worker tasks (overridable in tests)."""
    return get_storage_adapter_for_settings(get_settings())


@celery_app.task(
    bind=True,
    name="cloudvault.process_uploaded_file",
    max_retries=3,
    soft_time_limit=90,
    time_limit=120,
)
def process_uploaded_file_task(self, file_id: str, force: bool = False) -> dict[str, object]:
    """Inspect metadata/type/size, scan with ClamAV if installed, and generate thumbnail."""
    settings = get_settings()
    parsed_id = uuid.UUID(file_id)
    session_factory = get_session_factory()
    task_id = getattr(self.request, "id", None)

    with session_factory() as db:
        storage = get_worker_storage_adapter()
        try:
            return inspect_and_process_file(
                db,
                storage=storage,
                file_id=parsed_id,
                settings=settings,
                task_id=task_id,
                force=force,
            )
        except (StorageAdapterError, OSError, SQLAlchemyError) as exc:
            db.rollback()
            retries_used = int(getattr(self.request, "retries", 0) or 0)
            max_retries = max(0, int(settings.CELERY_TASK_MAX_RETRIES))
            if retries_used < max_retries:
                countdown = max(1, int(settings.CELERY_RETRY_BACKOFF_SECONDS)) * (2**retries_used)
                logger.warning(
                    "Retrying file processing for %s (attempt %s/%s): %s",
                    file_id,
                    retries_used + 1,
                    max_retries,
                    exc,
                )
                try:
                    raise self.retry(exc=exc, countdown=countdown, max_retries=max_retries)
                except MaxRetriesExceededError:
                    pass

            logger.error("File processing exhausted retries for %s: %s", file_id, exc)
            mark_file_processing_failed(
                db,
                file_id=parsed_id,
                error_message=str(exc),
                task_id=task_id,
            )
            raise


@celery_app.task(
    bind=True,
    name="cloudvault.reconcile_all_storage",
    max_retries=2,
    soft_time_limit=120,
    time_limit=180,
)
def reconcile_all_storage_task(self, user_id: str | None = None) -> dict[str, int]:
    """Periodic/on-demand storage consistency reconciliation task."""
    session_factory = get_session_factory()
    target_uid = uuid.UUID(user_id) if user_id else None
    with session_factory() as db:
        storage = get_worker_storage_adapter()
        return reconcile_all_users_storage(db, storage, target_user_id=target_uid)


@celery_app.task(
    bind=True,
    name="cloudvault.cleanup_expired_shares",
    max_retries=2,
    soft_time_limit=60,
    time_limit=90,
)
def cleanup_expired_shares_task(self) -> dict[str, int]:
    """Periodic/on-demand cleanup marking expired active share links."""
    session_factory = get_session_factory()
    with session_factory() as db:
        return cleanup_expired_shares_batch(db)


@celery_app.task(
    bind=True,
    name="cloudvault.cleanup_incomplete_uploads",
    max_retries=2,
    soft_time_limit=90,
    time_limit=120,
)
def cleanup_incomplete_uploads_task(self) -> dict[str, int]:
    """Periodic cleanup deleting stale pending upload objects."""
    session_factory = get_session_factory()
    with session_factory() as db:
        storage = get_worker_storage_adapter()
        return cleanup_all_incomplete_uploads(db, storage)


def enqueue_file_processing(
    db,
    *,
    record: FileRecord,
    settings: Settings,
    force: bool = False,
) -> str | None:
    """Dispatch background file processing cleanly, degrading safely if broker is offline."""
    if settings.TASK_DISPATCH_BACKEND == "sqs":
        from app.adapters.queue import get_task_dispatcher

        db.commit()
        try:
            task_id = get_task_dispatcher(settings).dispatch_file_processing(
                str(record.id),
                force=force,
            )
            record.last_task_id = task_id
            record.processing_status = "queued"
            record.scan_status = "pending"
            record.processing_error = None
            db.commit()
            db.refresh(record)
            return task_id
        except Exception as exc:
            logger.warning("SQS queue dispatch unavailable for file %s: %s", record.id, exc)
            record.processing_status = "unavailable"
            record.scan_status = "unavailable"
            record.processing_error = (
                "Background queue is currently unavailable; processing and scan can be retried."
            )
            record_security_event(
                db,
                user_id=record.owner_id,
                file_id=record.id,
                category="upload",
                action="worker_unavailable",
                outcome="warning",
                detail=f"SQS queue unavailable when queuing '{record.original_filename}'.",
            )
            db.refresh(record)
            return None

    celery_app.conf.task_always_eager = settings.CELERY_TASK_ALWAYS_EAGER
    broker_url = settings.CELERY_BROKER_URL or settings.REDIS_URL
    if broker_url and celery_app.conf.broker_url != broker_url:
        celery_app.conf.broker_url = broker_url
        celery_app.conf.broker_use_ssl = _ssl_options_for_url(broker_url)
        for attr in ("_pool", "amqp", "control"):
            celery_app.__dict__.pop(attr, None)
    result_backend = settings.CELERY_RESULT_BACKEND or settings.REDIS_URL
    if result_backend and celery_app.conf.result_backend != result_backend:
        celery_app.conf.result_backend = result_backend
        celery_app.conf.redis_backend_use_ssl = _ssl_options_for_url(result_backend)
        celery_app._backend_cache = None

    db.commit()
    try:
        async_res = process_uploaded_file_task.apply_async(
            args=[str(record.id)],
            kwargs={"force": force},
            retry=False,
            ignore_result=not settings.CELERY_TASK_ALWAYS_EAGER,
        )
        task_id = str(async_res.id) if getattr(async_res, "id", None) else None
        if settings.CELERY_TASK_ALWAYS_EAGER:
            db.expire_all()
            db.refresh(record)
        else:
            record.last_task_id = task_id
            record.processing_status = "queued"
            record.scan_status = "pending"
            record.processing_error = None
            db.commit()
            db.refresh(record)
        return task_id
    except Exception as exc:  # Broker connection refused, timeout, or Redis unavailable
        logger.warning("Celery broker unavailable for file %s: %s", record.id, exc)
        record.processing_status = "unavailable"
        record.scan_status = "unavailable"
        record.processing_error = (
            "Background worker/broker is currently unavailable; processing and scan can be retried."
        )
        record_security_event(
            db,
            user_id=record.owner_id,
            file_id=record.id,
            category="upload",
            action="worker_unavailable",
            outcome="warning",
            detail=(
                f"Background worker unavailable when queuing '{record.original_filename}'."
            ),
        )
        db.refresh(record)
        return None
