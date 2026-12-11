"""AWS Lambda entry points for API Gateway HTTP API (Mangum) and SQS background workers.

Production features:
- Cold start optimization with module-level initialization
- Structured logging with AWS request correlation
- Graceful error handling with partial batch failure reporting
- Settings caching for Lambda warm starts
- Database connection pooling via RDS Proxy
"""

import json
import uuid
from typing import Any

from mangum import Mangum

from app.adapters.storage import get_storage_adapter_for_settings
from app.core.config import Settings, get_settings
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
    """AWS Lambda handler bridging API Gateway HTTP API v2 events into FastAPI.

    Handles:
    - HTTP API v2 payload format (API Gateway v2)
    - ALB-style events
    - Direct Lambda invocation for testing
    """
    aws_req_id = getattr(context, "aws_request_id", None)
    token = aws_request_id_ctx.set(aws_req_id)

    try:
        # Mangum handles API Gateway v2 HTTP API format automatically
        return _mangum_adapter(event, context)
    except Exception as exc:
        logger.exception("Unhandled exception in API handler: %s", exc)
        return {
            "statusCode": 500,
            "headers": {"Content-Type": "application/json"},
            "body": json.dumps(
                {
                    "error": {
                        "code": "INTERNAL_SERVER_ERROR",
                        "message": "An unexpected error occurred.",
                        "request_id": aws_req_id,
                    }
                }
            ),
        }
    finally:
        aws_request_id_ctx.reset(token)


def sqs_worker_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """AWS Lambda SQS consumer executing file inspection and maintenance tasks.

    Production features:
    - Partial batch failure reporting (SQS ReportBatchItemFailures)
    - Per-message error isolation
    - Correlation ID propagation for tracing
    - Schema version validation
    - Graceful handling of unknown task types
    - Structured logging with task context
    """
    aws_req_id = getattr(context, "aws_request_id", None)
    token = aws_request_id_ctx.set(aws_req_id)

    settings = get_settings()
    session_factory = get_session_factory()
    storage = get_storage_adapter_for_settings(settings)

    batch_failures: list[dict[str, str]] = []

    try:
        for record in event.get("Records", []):
            message_id = str(record.get("messageId", ""))
            receipt_handle = record.get("receiptHandle", "")

            try:
                body = json.loads(record.get("body", "{}"))

                # Validate envelope schema
                schema_version = str(body.get("schema_version", "1.0"))
                if schema_version not in ("1.0", "1.1"):
                    logger.warning(
                        "Unknown SQS envelope schema version: %s (messageId=%s)",
                        schema_version,
                        message_id,
                    )

                task_name = str(body.get("task", ""))
                correlation_id = str(body.get("correlation_id", message_id))

                # Set correlation context for logging
                extra_context = {
                    "task_name": task_name,
                    "message_id": message_id,
                    "correlation_id": correlation_id,
                    "schema_version": schema_version,
                }

                with session_factory() as db:
                    if task_name == "cloudvault.process_uploaded_file":
                        file_id = uuid.UUID(str(body["file_id"]))
                        logger.info("Processing file upload", extra={"extra_fields": extra_context})
                        inspect_and_process_file(
                            db,
                            storage=storage,
                            file_id=file_id,
                            settings=settings,
                            task_id=message_id,
                            force=bool(body.get("force", False)),
                        )
                    elif task_name == "cloudvault.cleanup_expired_shares":
                        logger.info("Running expired shares cleanup", extra={"extra_fields": extra_context})
                        cleanup_expired_shares_batch(db)
                    elif task_name == "cloudvault.cleanup_incomplete_uploads":
                        logger.info("Running incomplete upload cleanup", extra={"extra_fields": extra_context})
                        cleanup_all_incomplete_uploads(db, storage)
                    elif task_name == "cloudvault.reconcile_all_storage":
                        logger.info("Running storage reconciliation", extra={"extra_fields": extra_context})
                        payload = body.get("payload") or {}
                        uid = payload.get("user_id")
                        reconcile_all_users_storage(
                            db,
                            storage,
                            target_user_id=uuid.UUID(uid) if uid else None,
                        )
                    else:
                        logger.warning(
                            "Ignoring unknown SQS task: %s (messageId=%s)",
                            task_name,
                            message_id,
                        )

            except json.JSONDecodeError as exc:
                logger.exception("Failed to parse SQS message body: %s (messageId=%s)", exc, message_id)
                if message_id:
                    batch_failures.append({"itemIdentifier": message_id})
            except KeyError as exc:
                logger.exception("Missing required field in SQS envelope: %s (messageId=%s)", exc, message_id)
                if message_id:
                    batch_failures.append({"itemIdentifier": message_id})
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

    if batch_failures:
        logger.warning(
            "SQS batch completed with %d failures",
            len(batch_failures),
            extra={"extra_fields": {"failures": batch_failures}},
        )

    return {"batchItemFailures": batch_failures}