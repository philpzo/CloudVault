"""Centralized FastAPI exception handling and error response formatting."""

from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.adapters.storage import StorageAdapterError
from app.core.logging import get_logger, request_id_ctx

logger = get_logger("cloudvault.exceptions")


def _build_error_payload(
    *,
    code: str,
    message: str,
    details: Any = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "error": {
            "code": code,
            "message": message,
        }
    }
    request_id = request_id_ctx.get()
    if request_id:
        payload["error"]["request_id"] = request_id
    if details is not None:
        payload["error"]["details"] = details
    return payload


async def http_exception_handler(
    request: Request, exc: StarletteHTTPException
) -> JSONResponse:
    """Handle FastAPI and Starlette HTTP exceptions uniformly."""
    logger.warning(
        "HTTP exception on %s %s: status=%s detail=%s",
        request.method,
        request.url.path,
        exc.status_code,
        exc.detail,
    )
    return JSONResponse(
        status_code=exc.status_code,
        content=_build_error_payload(
            code=f"HTTP_{exc.status_code}",
            message=str(exc.detail) if exc.detail else "Request failed",
        ),
        headers=exc.headers,
    )


def _sanitize_validation_errors(errors: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Strip raw submitted values ('input') so passwords or secrets are never echoed back."""
    sanitized: list[dict[str, Any]] = []
    for err in jsonable_encoder(errors):
        if isinstance(err, dict):
            cleaned = {k: v for k, v in err.items() if k != "input"}
            sanitized.append(cleaned)
    return sanitized


async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    """Handle Pydantic/FastAPI request validation errors uniformly without leaking inputs."""
    safe_errors = _sanitize_validation_errors(exc.errors())
    logger.warning(
        "Validation error on %s %s: %s",
        request.method,
        request.url.path,
        safe_errors,
    )
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content=_build_error_payload(
            code="VALIDATION_ERROR",
            message="Request validation failed",
            details=safe_errors,
        ),
    )


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Catch unexpected errors without leaking internal tracebacks."""
    logger.exception(
        "Unhandled server exception on %s %s",
        request.method,
        request.url.path,
        exc_info=exc,
    )
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content=_build_error_payload(
            code="INTERNAL_SERVER_ERROR",
            message="An unexpected internal error occurred.",
        ),
    )


async def database_exception_handler(
    request: Request, exc: SQLAlchemyError
) -> JSONResponse:
    """Handle database errors safely without leaking SQL or schema details."""
    logger.exception(
        "Database error on %s %s",
        request.method,
        request.url.path,
        exc_info=exc,
    )
    if isinstance(exc, IntegrityError):
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content=_build_error_payload(
                code="DATABASE_CONFLICT",
                message="A conflicting record already exists.",
            ),
        )
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content=_build_error_payload(
            code="DATABASE_UNAVAILABLE",
            message="Database service is currently unavailable.",
        ),
    )


async def storage_exception_handler(
    request: Request, exc: StorageAdapterError
) -> JSONResponse:
    """Handle object storage errors safely without leaking internal endpoints/keys."""
    logger.exception(
        "Object storage error on %s %s: %s",
        request.method,
        request.url.path,
        exc,
        exc_info=exc,
    )
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content=_build_error_payload(
            code="STORAGE_UNAVAILABLE",
            message="Object storage service is currently unavailable.",
        ),
    )


def register_exception_handlers(app: FastAPI) -> None:
    """Register centralized exception handlers on the FastAPI app."""
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)  # type: ignore[arg-type]
    app.add_exception_handler(RequestValidationError, validation_exception_handler)  # type: ignore[arg-type]
    app.add_exception_handler(SQLAlchemyError, database_exception_handler)  # type: ignore[arg-type]
    app.add_exception_handler(StorageAdapterError, storage_exception_handler)  # type: ignore[arg-type]
    app.add_exception_handler(Exception, unhandled_exception_handler)
