"""Modular background task dispatch contract supporting local Celery and AWS SQS."""

from abc import ABC, abstractmethod
from datetime import datetime, timezone
import json
from typing import Any

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import Settings


class QueueDispatchError(RuntimeError):
    """Raised when asynchronous queue publishing fails."""


class TaskDispatcher(ABC):
    """Abstraction decouples API endpoints from Celery vs AWS SQS transport."""

    @abstractmethod
    def dispatch_file_processing(self, file_id: str, *, force: bool = False) -> str | None:
        """Enqueue uploaded file verification, thumbnailing, and scan work."""

    @abstractmethod
    def dispatch_maintenance(
        self, task_name: str, payload: dict[str, Any] | None = None
    ) -> str | None:
        """Enqueue periodic or on-demand maintenance task."""


class CeleryTaskDispatcher(TaskDispatcher):
    """Local Celery + Redis dispatcher (default local runtime)."""

    def dispatch_file_processing(self, file_id: str, *, force: bool = False) -> str | None:
        from app.workers.tasks import process_uploaded_file_task

        res = process_uploaded_file_task.apply_async(
            args=[file_id],
            kwargs={"force": force},
            retry=False,
        )
        return str(res.id) if getattr(res, "id", None) else None

    def dispatch_maintenance(
        self, task_name: str, payload: dict[str, Any] | None = None
    ) -> str | None:
        from app.workers.celery_app import celery_app

        res = celery_app.send_task(task_name, kwargs=payload or {}, retry=False)
        return str(res.id) if getattr(res, "id", None) else None


class SQSTaskDispatcher(TaskDispatcher):
    """AWS SQS asynchronous task producer using IAM role credentials (no static secrets)."""

    def __init__(self, settings: Settings, *, sqs_client: Any | None = None) -> None:
        if not settings.AWS_SQS_QUEUE_URL:
            raise QueueDispatchError(
                "AWS_SQS_QUEUE_URL must be configured when TASK_DISPATCH_BACKEND='sqs'."
            )
        self._queue_url = settings.AWS_SQS_QUEUE_URL
        self._client = sqs_client or boto3.client("sqs", region_name=settings.AWS_REGION)

    def _send_envelope(self, body: dict[str, Any], *, task_name: str) -> str:
        params: dict[str, Any] = {
            "QueueUrl": self._queue_url,
            "MessageBody": json.dumps(body, default=str),
            "MessageAttributes": {
                "TaskName": {"DataType": "String", "StringValue": task_name},
            },
        }
        if self._queue_url.endswith(".fifo"):
            params["MessageGroupId"] = body.get("file_id") or task_name
            params["MessageDeduplicationId"] = (
                f"{task_name}:{body.get('file_id', 'batch')}:{datetime.now(timezone.utc).timestamp()}"
            )
        try:
            resp = self._client.send_message(**params)
            return str(resp.get("MessageId", ""))
        except (ClientError, BotoCoreError) as exc:
            raise QueueDispatchError(f"Failed to enqueue SQS message for {task_name}.") from exc

    def dispatch_file_processing(self, file_id: str, *, force: bool = False) -> str | None:
        envelope = {
            "schema_version": "1.0",
            "task": "cloudvault.process_uploaded_file",
            "file_id": file_id,
            "force": force,
            "dispatched_at": datetime.now(timezone.utc).isoformat(),
        }
        return self._send_envelope(envelope, task_name="cloudvault.process_uploaded_file")

    def dispatch_maintenance(
        self, task_name: str, payload: dict[str, Any] | None = None
    ) -> str | None:
        envelope = {
            "schema_version": "1.0",
            "task": task_name,
            "payload": payload or {},
            "dispatched_at": datetime.now(timezone.utc).isoformat(),
        }
        return self._send_envelope(envelope, task_name=task_name)


def get_task_dispatcher(settings: Settings) -> TaskDispatcher:
    """Return configured background dispatcher ('celery' locally, 'sqs' on AWS)."""
    if settings.TASK_DISPATCH_BACKEND == "sqs":
        return SQSTaskDispatcher(settings)
    return CeleryTaskDispatcher()
