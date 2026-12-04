"""Celery background worker package for CloudVault."""

from app.workers.celery_app import celery_app

__all__ = ["celery_app"]
