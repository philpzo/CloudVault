"""Celery application configured with Redis broker, timeouts, and beat schedules."""

import ssl

from celery import Celery

from app.core.config import Settings, get_settings


def _ssl_options_for_url(url: str) -> dict[str, object] | None:
    """Return TLS options when connecting to managed Redis over rediss://."""
    if url.strip().lower().startswith("rediss://") and "ssl_cert_reqs" not in url.lower():
        return {"ssl_cert_reqs": ssl.CERT_REQUIRED}
    return None


def build_celery_app(settings: Settings | None = None) -> Celery:
    """Create and configure the CloudVault Celery instance."""
    cfg = settings or get_settings()
    broker_url = cfg.CELERY_BROKER_URL or cfg.REDIS_URL or "redis://127.0.0.1:6379/0"
    result_backend = cfg.CELERY_RESULT_BACKEND or cfg.REDIS_URL or broker_url

    app = Celery(
        "cloudvault",
        broker=broker_url,
        backend=result_backend,
        include=["app.workers.tasks"],
    )
    broker_ssl = _ssl_options_for_url(broker_url)
    backend_ssl = _ssl_options_for_url(result_backend)
    app.conf.update(
        task_serializer="json",
        result_serializer="json",
        accept_content=["json"],
        timezone="UTC",
        enable_utc=True,
        task_always_eager=cfg.CELERY_TASK_ALWAYS_EAGER,
        task_eager_propagates=False,
        task_acks_late=True,
        task_reject_on_worker_lost=True,
        worker_prefetch_multiplier=1,
        task_track_started=True,
        task_time_limit=cfg.CELERY_TASK_TIME_LIMIT,
        task_soft_time_limit=cfg.CELERY_TASK_SOFT_TIME_LIMIT,
        result_expires=cfg.CELERY_RESULT_EXPIRES_SECONDS,
        broker_use_ssl=broker_ssl,
        redis_backend_use_ssl=backend_ssl,
        redis_socket_connect_timeout=cfg.CELERY_BROKER_CONNECT_TIMEOUT,
        redis_socket_timeout=cfg.CELERY_REDIS_SOCKET_TIMEOUT,
        redis_retry_on_timeout=False,
        result_backend_always_retry=False,
        result_backend_max_retries=0,
        result_backend_transport_options={
            "socket_connect_timeout": cfg.CELERY_BROKER_CONNECT_TIMEOUT,
            "socket_timeout": cfg.CELERY_REDIS_SOCKET_TIMEOUT,
            "retry_on_timeout": False,
            "max_retries": 0,
        },
        broker_connection_retry=False,
        broker_connection_retry_on_startup=False,
        broker_connection_timeout=cfg.CELERY_BROKER_CONNECT_TIMEOUT,
        broker_connection_max_retries=0,
        broker_transport_options={
            "socket_connect_timeout": cfg.CELERY_BROKER_CONNECT_TIMEOUT,
            "socket_timeout": cfg.CELERY_REDIS_SOCKET_TIMEOUT,
            "retry_on_timeout": False,
            "max_retries": 0,
        },
        beat_schedule={
            "cleanup-incomplete-uploads-every-15m": {
                "task": "cloudvault.cleanup_incomplete_uploads",
                "schedule": 900.0,
            },
            "cleanup-expired-shares-every-15m": {
                "task": "cloudvault.cleanup_expired_shares",
                "schedule": 900.0,
            },
            "reconcile-storage-hourly": {
                "task": "cloudvault.reconcile_all_storage",
                "schedule": 3600.0,
            },
        },
    )
    return app


celery_app = build_celery_app()
