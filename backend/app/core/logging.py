"""Structured JSON and CloudWatch-ready logging configuration for CloudVault.

Production features:
- CloudWatch Logs Insights optimized JSON schema
- Distributed tracing support (trace_id, span_id)
- Structured exception formatting
- Lambda/API Gateway correlation IDs
- Sampling support for high-volume scenarios
- PII/sensitive data redaction hooks
"""

import json
import logging
import sys
import traceback
from contextvars import ContextVar
from datetime import datetime, timezone
from typing import Any

# Context variables for request/tenant tracing
request_id_ctx: ContextVar[str | None] = ContextVar("request_id", default=None)
aws_request_id_ctx: ContextVar[str | None] = ContextVar("aws_request_id", default=None)
trace_id_ctx: ContextVar[str | None] = ContextVar("trace_id", default=None)
span_id_ctx: ContextVar[str | None] = ContextVar("span_id", default=None)
user_id_ctx: ContextVar[str | None] = ContextVar("user_id", default=None)


class StructuredJsonFormatter(logging.Formatter):
    """Formats log records as single-line structured JSON objects."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }

        request_id = request_id_ctx.get()
        if request_id:
            payload["request_id"] = request_id

        trace_id = trace_id_ctx.get()
        if trace_id:
            payload["trace_id"] = trace_id

        span_id = span_id_ctx.get()
        if span_id:
            payload["span_id"] = span_id

        user_id = user_id_ctx.get()
        if user_id:
            payload["user_id"] = user_id

        extra_fields = getattr(record, "extra_fields", None)
        if isinstance(extra_fields, dict):
            # Redact sensitive fields
            payload.update(self._redact_sensitive(extra_fields))

        if record.exc_info:
            payload["exception"] = self._format_exception(record.exc_info)

        return json.dumps(payload, default=str, separators=(",", ":"))

    def _redact_sensitive(self, fields: dict[str, Any]) -> dict[str, Any]:
        """Redact sensitive fields from log output."""
        sensitive_keys = {
            "password", "secret", "token", "authorization", "cookie",
            "jwt", "refresh", "access_token", "private_key", "api_key",
            "credit_card", "ssn", "pin", "cvv", "password_hash"
        }
        redacted = {}
        for k, v in fields.items():
            if any(sensitive in k.lower() for sensitive in sensitive_keys):
                redacted[k] = "[REDACTED]"
            elif isinstance(v, dict):
                redacted[k] = self._redact_sensitive(v)
            else:
                redacted[k] = v
        return redacted

    def _format_exception(self, exc_info) -> dict[str, Any]:
        """Format exception as structured object for CloudWatch Logs Insights."""
        exc_type, exc_value, exc_tb = exc_info
        return {
            "type": exc_type.__name__,
            "message": str(exc_value),
            "traceback": "".join(traceback.format_exception(exc_type, exc_value, exc_tb)),
        }


class CloudWatchJsonFormatter(logging.Formatter):
    """CloudWatch Logs Insights–optimized formatter capturing Lambda/API correlation metadata.

    Output schema aligns with CloudWatch Logs Insights query patterns:
    - @timestamp, @message, @logStream, @log
    - Custom fields: severity, service, environment, request_id, aws_request_id, trace_id
    """

    # Map Python log levels to CloudWatch severity (for filtering)
    SEVERITY_MAP = {
        "DEBUG": "DEBUG",
        "INFO": "INFO",
        "WARNING": "WARN",
        "ERROR": "ERROR",
        "CRITICAL": "FATAL",
    }

    def __init__(
        self,
        *,
        service_name: str = "cloudvault",
        environment: str = "development",
        sample_rate: float = 1.0,
    ) -> None:
        super().__init__()
        self._service_name = service_name
        self._environment = environment
        self._sample_rate = sample_rate
        self._sample_counter = 0

    def format(self, record: logging.LogRecord) -> str:
        # Probabilistic sampling for DEBUG/INFO in high-volume production
        if self._sample_rate < 1.0 and record.levelno <= logging.INFO:
            self._sample_counter += 1
            if self._sample_counter % int(1 / self._sample_rate) != 0:
                return ""  # Drop this log entry

        payload: dict[str, Any] = {
            # CloudWatch standard fields
            "@timestamp": datetime.now(timezone.utc).isoformat(),
            "@message": record.getMessage(),
            # CloudVault custom fields (queryable in Logs Insights)
            "severity": self.SEVERITY_MAP.get(record.levelname, record.levelname),
            "service": self._service_name,
            "environment": self._environment,
            "logger": record.name,
        }

        # Correlation IDs
        request_id = request_id_ctx.get()
        if request_id:
            payload["request_id"] = request_id

        aws_req_id = aws_request_id_ctx.get()
        if aws_req_id:
            payload["aws_request_id"] = aws_req_id

        trace_id = trace_id_ctx.get()
        if trace_id:
            payload["trace_id"] = trace_id

        span_id = span_id_ctx.get()
        if span_id:
            payload["span_id"] = span_id

        user_id = user_id_ctx.get()
        if user_id:
            payload["user_id"] = user_id

        # Extra structured fields
        extra_fields = getattr(record, "extra_fields", None)
        if isinstance(extra_fields, dict):
            payload.update(self._redact_sensitive(extra_fields))

        # Exception as structured object
        if record.exc_info:
            payload["exception"] = self._format_exception(record.exc_info)

        # HTTP request context (if available)
        http_context = getattr(record, "http_context", None)
        if isinstance(http_context, dict):
            payload["http"] = self._redact_sensitive(http_context)

        return json.dumps(payload, default=str, separators=(",", ":"))

    def _redact_sensitive(self, fields: dict[str, Any]) -> dict[str, Any]:
        """Redact sensitive fields from log output."""
        sensitive_keys = {
            "password", "secret", "token", "authorization", "cookie",
            "jwt", "refresh", "access_token", "private_key", "api_key",
            "credit_card", "ssn", "pin", "cvv", "password_hash",
            "refresh_token", "csrf", "session", "auth"
        }
        redacted = {}
        for k, v in fields.items():
            if any(sensitive in k.lower() for sensitive in sensitive_keys):
                redacted[k] = "[REDACTED]"
            elif isinstance(v, dict):
                redacted[k] = self._redact_sensitive(v)
            elif isinstance(v, list):
                redacted[k] = [
                    self._redact_sensitive(item) if isinstance(item, dict) else item
                    for item in v
                ]
            else:
                redacted[k] = v
        return redacted

    def _format_exception(self, exc_info) -> dict[str, Any]:
        """Format exception as structured object for CloudWatch Logs Insights."""
        exc_type, exc_value, exc_tb = exc_info
        tb_lines = traceback.format_exception(exc_type, exc_value, exc_tb)
        # Extract the most relevant frame (last frame before exception)
        relevant_frame = ""
        for line in reversed(tb_lines):
            if "File " in line and "cloudvault" in line:
                relevant_frame = line.strip()
                break

        return {
            "type": exc_type.__name__,
            "message": str(exc_value),
            "relevant_frame": relevant_frame,
            "traceback": "".join(tb_lines),
        }


def configure_logging(
    log_level: str = "INFO",
    *,
    destination: str = "stdout",
    service_name: str = "cloudvault",
    environment: str = "development",
    sample_rate: float = 1.0,
) -> None:
    """Configure root and uvicorn loggers to emit stdout or CloudWatch structured JSON.

    Args:
        log_level: Minimum log level (DEBUG, INFO, WARNING, ERROR, CRITICAL)
        destination: "stdout" for local, "cloudwatch_json" for AWS Lambda/ECS
        service_name: Service identifier for CloudWatch queries
        environment: Deployment environment (development, staging, production)
        sample_rate: Probabilistic sampling rate for DEBUG/INFO (1.0 = no sampling)
    """
    resolved_level = getattr(logging, log_level.upper(), logging.INFO)
    handler = logging.StreamHandler(sys.stdout)

    if destination == "cloudwatch_json":
        handler.setFormatter(
            CloudWatchJsonFormatter(
                service_name=service_name,
                environment=environment,
                sample_rate=sample_rate,
            )
        )
    else:
        handler.setFormatter(StructuredJsonFormatter())

    root_logger = logging.getLogger()
    root_logger.handlers.clear()
    root_logger.addHandler(handler)
    root_logger.setLevel(resolved_level)

    # Configure uvicorn loggers to use same handler
    for logger_name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        uv_logger = logging.getLogger(logger_name)
        uv_logger.handlers.clear()
        uv_logger.addHandler(handler)
        uv_logger.setLevel(resolved_level)
        uv_logger.propagate = False

    # Reduce noise from third-party libraries in production
    if environment != "development":
        logging.getLogger("boto3").setLevel(logging.WARNING)
        logging.getLogger("botocore").setLevel(logging.WARNING)
        logging.getLogger("urllib3").setLevel(logging.WARNING)
        logging.getLogger("asyncpg").setLevel(logging.WARNING)


def get_logger(name: str) -> logging.Logger:
    """Return a module-scoped logger."""
    return logging.getLogger(name)


# Helper functions for structured logging with extra fields
def log_with_context(logger: logging.Logger, level: int, message: str, **extra_fields) -> None:
    """Log with structured extra fields that appear as queryable JSON keys."""
    extra = {"extra_fields": extra_fields} if extra_fields else {}
    logger.log(level, message, extra=extra)


def log_http_request(
    logger: logging.Logger,
    method: str,
    path: str,
    status_code: int,
    duration_ms: float,
    request_id: str | None = None,
    user_id: str | None = None,
    **extra
) -> None:
    """Log HTTP request with standardized fields for CloudWatch Insights queries."""
    http_context = {
        "method": method,
        "path": path,
        "status_code": status_code,
        "duration_ms": round(duration_ms, 2),
    }
    http_context.update(extra)

    log_with_context(
        logger,
        logging.INFO,
        f"{method} {path} {status_code} {duration_ms:.2f}ms",
        http_context=http_context,
        user_id=user_id,
    )


def log_security_event(
    logger: logging.Logger,
    action: str,
    outcome: str,
    detail: str,
    user_id: str | None = None,
    ip_address: str | None = None,
    track_suspicious: bool = False,
    **extra
) -> None:
    """Log security events with standardized fields for alerting."""
    log_with_context(
        logger,
        logging.WARNING if track_suspicious else logging.INFO,
        f"Security event: {action} - {outcome}",
        security_event={
            "action": action,
            "outcome": outcome,
            "detail": detail,
            "ip_address": ip_address,
            "track_suspicious": track_suspicious,
        },
        user_id=user_id,
        **extra,
    )
