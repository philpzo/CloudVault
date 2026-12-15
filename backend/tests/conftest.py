"""Shared pytest isolation fixtures preventing unit tests from hitting live local services."""

import os

import pytest

from app.core.config import get_settings
from app.workers.celery_app import celery_app


def _sync_celery_conf() -> None:
    cfg = get_settings()
    broker_url = cfg.CELERY_BROKER_URL or cfg.REDIS_URL or "redis://127.0.0.1:6379/0"
    result_backend = cfg.CELERY_RESULT_BACKEND or cfg.REDIS_URL or broker_url
    celery_app.conf.broker_url = broker_url
    celery_app.conf.result_backend = result_backend
    celery_app.conf.task_always_eager = cfg.CELERY_TASK_ALWAYS_EAGER
    celery_app.conf.broker_connection_timeout = cfg.CELERY_BROKER_CONNECT_TIMEOUT
    celery_app.conf.redis_socket_connect_timeout = cfg.CELERY_BROKER_CONNECT_TIMEOUT
    celery_app.conf.redis_socket_timeout = cfg.CELERY_REDIS_SOCKET_TIMEOUT
    transport_opts = {
        "socket_connect_timeout": cfg.CELERY_BROKER_CONNECT_TIMEOUT,
        "socket_timeout": cfg.CELERY_REDIS_SOCKET_TIMEOUT,
        "retry_on_timeout": False,
        "max_retries": 0,
    }
    celery_app.conf.broker_transport_options = dict(transport_opts)
    celery_app.conf.result_backend_transport_options = dict(transport_opts)
    for attr in ("_pool", "amqp", "control"):
        celery_app.__dict__.pop(attr, None)
    celery_app._backend_cache = None


@pytest.fixture(autouse=True)
def _isolate_test_broker(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch):
    """Prevent SQLite/mocked tests from accidentally publishing to live local Redis.

    Live infrastructure tests marked with ``@pytest.mark.live_infra`` opt out of this
    isolation so they can exercise real PostgreSQL, Redis, Celery, and SILO/MinIO.
    """
    if request.node.get_closest_marker("live_infra"):
        get_settings.cache_clear()
        _sync_celery_conf()
        yield
        get_settings.cache_clear()
        _sync_celery_conf()
        return

    monkeypatch.setenv("CELERY_BROKER_URL", "redis://127.0.0.1:59999/0")
    monkeypatch.setenv("CELERY_RESULT_BACKEND", "redis://127.0.0.1:59999/1")
    monkeypatch.setenv("REDIS_URL", "redis://127.0.0.1:59999/0")
    monkeypatch.setenv("CELERY_BROKER_CONNECT_TIMEOUT", "0.1")
    monkeypatch.setenv("CELERY_REDIS_SOCKET_TIMEOUT", "0.1")
    if "CELERY_TASK_ALWAYS_EAGER" not in os.environ:
        monkeypatch.setenv("CELERY_TASK_ALWAYS_EAGER", "false")
    get_settings.cache_clear()
    _sync_celery_conf()
    yield
    get_settings.cache_clear()
    _sync_celery_conf()
