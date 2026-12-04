"""AWS Lambda entry points for API Gateway HTTP API (Mangum) and SQS background workers."""

import json
import uuid
from typing import Any

from mangum import Mangum

from app.adapters.storage import get_storage_adapter_for_settings
from app.core.config import get_settings
from app.core.logging import aws_request_id_ctx, get_logger
from app.database.session import get_session_factory
from app.main import app
from app.services.processing_service import (
    cleanup_all_incomplete_uploads,
    cleanup_expired_shares_batch,
    inspect_and_process_file,
    reconcile_all_users_storage,
)

logger = get_logger("cloudvault.lambda")

_mangum_adapter = Mangum(app, lifespan="off")


def api_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """AWS Lambda handler bridging API Gateway HTTP API events into FastAPI."""
    aws_req_id = getattr(context, "aws_request_id", None)
    token = aws_request_id_ctx.set(aws_req_id)
    try:
        return _mangum_adapter(event, context)
    finally:
        aws_request_id_ctx.reset(token)


def sqs_worker_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """AWS Lambda SQS consumer executing file inspection and maintenance tasks cleanly."""
    aws_req_id = getattr(context, "aws_request_id", None)
    token = aws_request_id_ctx.set(aws_req_id)
    settings = get_settings()
    session_factory = get_session_factory()
    storage = get_storage_adapter_for_settings(settings)
    batch_failures: list[dict[str, str]] = []

    try:
        for record in event.get("Records", []):
            message_id = str(record.get("messageId", ""))
            try:
                body = json.loads(record.get("body", "{}"))
                task_name = str(body.get("task", ""))

                with session_factory() as db:
                    if task_name == "cloudvault.process_uploaded_file":
                        file_id = uuid.UUID(str(body["file_id"]))
                        inspect_and_process_file(
                            db,
                            storage=storage,
                            file_id=file_id,
                            settings=settings,
                            task_id=message_id,
                            force=bool(body.get("force", False)),
                        )
                    elif task_name == "cloudvault.cleanup_expired_shares":
                        cleanup_expired_shares_batch(db)
                    elif task_name == "cloudvault.cleanup_incomplete_uploads":
                        cleanup_all_incomplete_uploads(db, storage)
                    elif task_name == "cloudvault.reconcile_all_storage":
                        payload = body.get("payload") or {}
                        uid = payload.get("user_id")
                        reconcile_all_users_storage(
                            db,
                            storage,
                            target_user_id=uuid.UUID(uid) if uid else None,
                        )
                    else:
                        logger.warning("Ignoring unknown SQS task envelope: %s", task_name)
            except Exception as exc:
                logger.exception(
                    "SQS record processing failed for messageId=%s: %s",
                    message_id,
                    exc,
                )
                if message_id:
                    batch_failures.append({"itemIdentifier": message_id})
    finally:
        aws_request_id_ctx.reset(token)

    return {"batchItemFailures": batch_failures}
