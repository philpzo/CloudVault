"""CloudVault FastAPI application entry point with zero-trust HTTP hardening."""

import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_v1_router
from app.core.config import Settings, get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging, get_logger, request_id_ctx
from app.core.security import api_rate_limiter


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Manage application startup and shutdown lifecycle."""
    settings = get_settings()
    logger = get_logger("cloudvault.lifecycle")
    logger.info(
        "Starting %s backend (env=%s, version=%s)",
        settings.APP_NAME,
        settings.APP_ENV,
        settings.APP_VERSION,
    )
    yield
    logger.info("Shutting down %s backend", settings.APP_NAME)


def _apply_security_headers(
    response: Response, *, path: str, settings: Settings
) -> None:
    """Attach baseline OWASP HTTP security headers on every response."""
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    )
    response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
    response.headers.setdefault("Cross-Origin-Resource-Policy", "same-site")

    is_docs = path in {"/docs", "/redoc", "/openapi.json"}
    if not is_docs:
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        )

    if any(
        seg in path
        for seg in ("/auth/", "/shares", "/public/shares", "/activity", "/permissions")
    ):
        response.headers.setdefault("Cache-Control", "no-store")
        response.headers.setdefault("Pragma", "no-cache")

    if settings.COOKIE_SECURE or settings.APP_ENV.lower() == "production":
        response.headers.setdefault(
            "Strict-Transport-Security",
            "max-age=31536000; includeSubDomains",
        )


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application instance."""
    settings: Settings = get_settings()
    configure_logging(
        settings.LOG_LEVEL,
        destination=settings.LOG_DESTINATION,
        service_name=settings.APP_NAME.lower(),
        environment=settings.APP_ENV,
    )
    logger = get_logger("cloudvault.http")
    is_production = settings.APP_ENV.strip().lower() == "production"

    app = FastAPI(
        title=f"{settings.APP_NAME} API",
        description="CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System",
        version=settings.APP_VERSION,
        docs_url=None if is_production else "/docs",
        redoc_url=None if is_production else "/redoc",
        openapi_url=None if is_production else "/openapi.json",
        lifespan=lifespan,
    )

    if settings.ALLOWED_HOSTS and settings.ALLOWED_HOSTS != ["*"]:
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.ALLOWED_HOSTS)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "X-CSRF-Token",
            "X-Request-ID",
            "Accept",
        ],
        expose_headers=["X-Request-ID", "Content-Disposition", "Retry-After"],
    )

    @app.middleware("http")
    async def security_and_request_middleware(request: Request, call_next) -> Response:
        active_settings = get_settings()
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        token = request_id_ctx.set(request_id)
        started_at = time.perf_counter()
        path = request.url.path
        client_ip = request.client.host if request.client else "unknown"

        try:
            # 1. Global API rate limiting (skip health checks & OPTIONS preflight)
            if (
                request.method != "OPTIONS"
                and path.startswith(active_settings.API_V1_PREFIX)
                and not path.startswith(f"{active_settings.API_V1_PREFIX}/health")
            ):
                try:
                    api_rate_limiter.check(
                        key=f"api:{client_ip}",
                        max_attempts=active_settings.API_RATE_LIMIT_MAX_REQUESTS,
                        window_seconds=active_settings.API_RATE_LIMIT_WINDOW_SECONDS,
                        detail="API rate limit exceeded. Please slow down requests.",
                    )
                except HTTPException as exc:
                    err_resp = JSONResponse(
                        status_code=exc.status_code,
                        content={
                            "error": {
                                "code": f"HTTP_{exc.status_code}",
                                "message": str(exc.detail),
                                "request_id": request_id,
                            }
                        },
                        headers=exc.headers,
                    )
                    err_resp.headers["X-Request-ID"] = request_id
                    _apply_security_headers(err_resp, path=path, settings=active_settings)
                    return err_resp

            # 2. Enforce strict request body limit before parsing JSON payloads
            content_length = request.headers.get("content-length")
            if content_length is not None:
                try:
                    declared_len = int(content_length)
                except ValueError:
                    declared_len = -1
                if declared_len < 0 or declared_len > active_settings.MAX_API_REQUEST_BYTES:
                    err_resp = JSONResponse(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        content={
                            "error": {
                                "code": "PAYLOAD_TOO_LARGE",
                                "message": (
                                    f"Request body exceeds maximum permitted API size of "
                                    f"{active_settings.MAX_API_REQUEST_BYTES} bytes."
                                ),
                                "request_id": request_id,
                            }
                        },
                    )
                    err_resp.headers["X-Request-ID"] = request_id
                    _apply_security_headers(err_resp, path=path, settings=active_settings)
                    return err_resp

            if request.method in {"POST", "PUT", "PATCH"}:
                raw_body = await request.body()
                if len(raw_body) > active_settings.MAX_API_REQUEST_BYTES:
                    err_resp = JSONResponse(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        content={
                            "error": {
                                "code": "PAYLOAD_TOO_LARGE",
                                "message": (
                                    f"Request body exceeds maximum permitted API size of "
                                    f"{active_settings.MAX_API_REQUEST_BYTES} bytes."
                                ),
                                "request_id": request_id,
                            }
                        },
                    )
                    err_resp.headers["X-Request-ID"] = request_id
                    _apply_security_headers(err_resp, path=path, settings=active_settings)
                    return err_resp

            response = await call_next(request)
            duration_ms = round((time.perf_counter() - started_at) * 1000, 2)
            response.headers["X-Request-ID"] = request_id
            _apply_security_headers(response, path=path, settings=active_settings)
            logger.info(
                "Request completed",
                extra={
                    "extra_fields": {
                        "method": request.method,
                        "path": path,
                        "status_code": response.status_code,
                        "duration_ms": duration_ms,
                    }
                },
            )
            return response
        finally:
            request_id_ctx.reset(token)

    register_exception_handlers(app)
    app.include_router(api_v1_router, prefix=settings.API_V1_PREFIX)

    return app


app = create_app()
