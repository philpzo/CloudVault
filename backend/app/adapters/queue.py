"""Modular background task dispatch contract supporting local Celery and AWS SQS."""

from abc import ABC, abstractmethod
from datetime import datetime, timezone
import json
import logging
import uuid
from typing import Any

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import Settings


logger = logging.getLogger("cloudvault.queue")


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
    """AWS SQS asynchronous task producer using IAM role credentials.

    Production features:
    - FIFO queue support with MessageGroupId and deduplication
    - Structured envelope with schema versioning for forward compatibility
    - Request tracing via correlation IDs
    - Configurable message attributes for filtering/monitoring
    - Graceful degradation with detailed error logging
    """

    ENVELOPE_SCHEMA_VERSION = "1.1"

    def __init__(
        self,
        settings: Settings,
        *,
        sqs_client: Any | None = None,
        default_delay_seconds: int = 0,
    ) -> None:
        if not settings.AWS_SQS_QUEUE_URL:
            raise QueueDispatchError(
                "AWS_SQS_QUEUE_URL must be configured when TASK_DISPATCH_BACKEND='sqs'."
            )
        self._queue_url = settings.AWS_SQS_QUEUE_URL
        self._is_fifo = self._queue_url.endswith(".fifo")
        self._client = sqs_client or boto3.client("sqs", region_name=settings.AWS_REGION)
        self._default_delay_seconds = default_delay_seconds

    def _send_envelope(
        self,
        body: dict[str, Any],
        *,
        task_name: str,
        delay_seconds: int | None = None,
        correlation_id: str | None = None,
    ) -> str | None:
        """Send a task envelope to SQS with production-grade attributes."""
        message_id = str(uuid.uuid4())
        correlation_id = correlation_id or message_id

        envelope = {
            "schema_version": self.ENVELOPE_SCHEMA_VERSION,
            "task": task_name,
            "correlation_id": correlation_id,
            "dispatched_at": datetime.now(timezone.utc).isoformat(),
            **body,
        }

        params: dict[str, Any] = {
            "QueueUrl": self._queue_url,
            "MessageBody": json.dumps(envelope, default=str),
            "MessageAttributes": {
                "TaskName": {"DataType": "String", "StringValue": task_name},
                "SchemaVersion": {"DataType": "String", "StringValue": self.ENVELOPE_SCHEMA_VERSION},
                "CorrelationId": {"DataType": "String", "StringValue": correlation_id},
            },
        }

        # FIFO queue requirements
        if self._is_fifo:
            group_id = body.get("file_id") or task_name.replace(".", "_")
            params["MessageGroupId"] = group_id
            params["MessageDeduplicationId"] = f"{task_name}:{body.get('file_id', 'batch')}:{correlation_id}"

        # Optional delay for scheduled tasks
        delay = delay_seconds if delay_seconds is not None else self._default_delay_seconds
        if delay > 0:
            params["DelaySeconds"] = min(delay, 900)  # SQS max delay is 15 minutes

        try:
            resp = self._client.send_message(**params)
            message_id = resp.get("MessageId", "")
            logger.info(
                "SQS task enqueued",
                extra={"extra_fields": {"task_name": task_name, "message_id": message_id, "correlation_id": correlation_id}},
            )
            return message_id
        except (ClientError, BotoCoreError) as exc:
            logger.exception("Failed to enqueue SQS message for %s", task_name)
            raise QueueDispatchError(f"Failed to enqueue SQS message for {task_name}.") from exc

    def dispatch_file_processing(self, file_id: str, *, force: bool = False) -> str | None:
        """Enqueue file processing with file_id as correlation for tracing."""
        return self._send_envelope(
            {
                "file_id": file_id,
                "force": force,
            },
            task_name="cloudvault.process_uploaded_file",
            correlation_id=file_id,
        )

    def dispatch_maintenance(
        self, task_name: str, payload: dict[str, Any] | None = None, *, delay_seconds: int | None = None
    ) -> str | None:
        """Enqueue maintenance task with optional delay."""
        return self._send_envelope(
            {"payload": payload or {}},
            task_name=task_name,
            delay_seconds=delay_seconds,
        )

    def dispatch_batch(
        self, entries: list[dict[str, Any]], *, task_name: str
    ) -> list[str]:
        """Batch send multiple messages in a single API call (max 10 per batch).

        Returns list of message IDs for successful entries.
        """
        if len(entries) > 10:
            raise QueueDispatchError("SQS batch send supports maximum 10 entries per request.")

        messages = []
        for i, entry in enumerate(entries):
            correlation_id = str(uuid.uuid4())
            envelope = {
                "schema_version": self.ENVELOPE_SCHEMA_VERSION,
                "task": task_name,
                "correlation_id": correlation_id,
                "dispatched_at": datetime.now(timezone.utc).isoformat(),
                **entry,
            }
            msg_params = {
                "Id": str(i),
                "MessageBody": json.dumps(envelope, default=str),
                "MessageAttributes": {
                    "TaskName": {"DataType": "String", "StringValue": task_name},
                    "SchemaVersion": {"DataType": "String", "StringValue": self.ENVELOPE_SCHEMA_VERSION},
                    "CorrelationId": {"DataType": "String", "StringValue": correlation_id},
                },
            }
            if self._is_fifo:
                group_id = entry.get("file_id") or task_name.replace(".", "_")
                msg_params["MessageGroupId"] = group_id
                msg_params["MessageDeduplicationId"] = f"{task_name}:{entry.get('file_id', 'batch')}:{correlation_id}"
            messages.append(msg_params)

        try:
            resp = self._client.send_message_batch(QueueUrl=self._queue_url, Entries=messages)
            successful = [entry["Id"] for entry in resp.get("Successful", [])]
            failed = resp.get("Failed", [])
            if failed:
                logger.warning("SQS batch send partial failure: %d failed", len(failed))
            return successful
        except (ClientError, BotoCoreError) as exc:
            logger.exception("Failed to batch enqueue SQS messages for %s", task_name)
            raise QueueDispatchError(f"Failed to batch enqueue SQS messages for {task_name}.") from exc


def get_task_dispatcher(settings: Settings) -> TaskDispatcher:
    """Return configured background dispatcher ('celery' locally, 'sqs' on AWS)."""
    if settings.TASK_DISPATCH_BACKEND == "sqs":
        return SQSTaskDispatcher(settings)
    return CeleryTaskDispatcher()
