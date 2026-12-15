"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]
ROOT_ENV_FILE = PROJECT_ROOT / ".env"

_DEV_DEFAULT_JWT_SECRET = "dev-only-insecure-cloudvault-jwt-secret-change-in-env-32b"


class Settings(BaseSettings):
    """Typed runtime configuration for the CloudVault backend."""

    model_config = SettingsConfigDict(
        env_file=str(ROOT_ENV_FILE) if ROOT_ENV_FILE.exists() else None,
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    APP_NAME: str = "CloudVault"
    APP_ENV: str = "development"
    APP_VERSION: str = "1.0.0"
    API_V1_PREFIX: str = "/api/v1"
    BACKEND_HOST: str = "0.0.0.0"
    BACKEND_PORT: int = 8000
    LOG_LEVEL: str = "INFO"
    LOG_DESTINATION: Literal["stdout", "cloudwatch_json"] = "stdout"
    CLOUDWATCH_LOG_GROUP: str = "/cloudvault/backend"

    # Cloud / AWS Migration Readiness Adapters (Local defaults stay MinIO + Local + Celery)
    STORAGE_BACKEND: Literal["minio", "aws_s3"] = "minio"
    IDENTITY_PROVIDER: Literal["local", "cognito"] = "local"
    TASK_DISPATCH_BACKEND: Literal["celery", "sqs"] = "celery"
    AWS_REGION: str = "us-east-1"
    AWS_S3_BUCKET_NAME: str | None = None
    AWS_KMS_KEY_ID: str | None = None
    AWS_S3_PRESIGNED_KMS_ENFORCED: bool = True
    AWS_COGNITO_USER_POOL_ID: str | None = None
    AWS_COGNITO_CLIENT_ID: str | None = None
    AWS_COGNITO_ISSUER: str | None = None
    AWS_SQS_QUEUE_URL: str | None = None

    CORS_ORIGINS: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173"]
    )
    ALLOWED_HOSTS: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["*"]
    )

    DATABASE_URL: str | None = None
    REDIS_URL: str | None = None

    # Celery & Background Processing (Module 8)
    CELERY_BROKER_URL: str | None = None
    CELERY_RESULT_BACKEND: str | None = None
    CELERY_TASK_ALWAYS_EAGER: bool = False
    CELERY_TASK_TIME_LIMIT: int = 120
    CELERY_TASK_SOFT_TIME_LIMIT: int = 90
    CELERY_TASK_MAX_RETRIES: int = 3
    CELERY_RETRY_BACKOFF_SECONDS: int = 15
    CELERY_RESULT_EXPIRES_SECONDS: int = 3600
    CELERY_REDIS_SOCKET_TIMEOUT: float = 0.5
    CELERY_BROKER_CONNECT_TIMEOUT: float = 0.5
    THUMBNAIL_MAX_SIZE: int = 256

    # ClamAV Malware Scanning Integration (Module 8)
    CLAMAV_ENABLED: bool = False
    CLAMAV_HOST: str | None = None
    CLAMAV_PORT: int = 3310
    CLAMAV_COMMAND: str = "clamscan"
    CLAMAV_TIMEOUT_SECONDS: int = 30

    # MinIO / S3-Compatible Object Storage (Module 3)
    MINIO_ENDPOINT: str = "localhost:9000"
    MINIO_PUBLIC_ENDPOINT: str | None = None
    MINIO_REGION: str = "us-east-1"
    MINIO_APP_ACCESS_KEY: str | None = None
    MINIO_APP_SECRET_KEY: str | None = None
    MINIO_BUCKET_NAME: str = "cloudvault-private"
    MINIO_USE_SSL: bool = False

    MAX_UPLOAD_SIZE_BYTES: int = 50 * 1024 * 1024  # 50 MiB
    MAX_PRESIGNED_EXPIRE_SECONDS: int = 900  # 15 minutes hard cap
    PRESIGNED_UPLOAD_EXPIRE_SECONDS: int = 300
    PRESIGNED_DOWNLOAD_EXPIRE_SECONDS: int = 300

    SECURITY_FAILURE_ALERT_THRESHOLD: int = 5
    SECURITY_FAILURE_WINDOW_SECONDS: int = 300

    # Authentication & Session Security (Module 2)
    JWT_SECRET_KEY: str = _DEV_DEFAULT_JWT_SECRET
    JWT_ALGORITHM: str = "HS256"
    JWT_ISSUER: str = "cloudvault-api"
    JWT_AUDIENCE: str = "cloudvault-client"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    REFRESH_COOKIE_NAME: str = "cloudvault_refresh_token"
    CSRF_COOKIE_NAME: str = "cloudvault_csrf_token"
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"

    DEFAULT_STORAGE_QUOTA_BYTES: int = 5 * 1024 * 1024 * 1024  # 5 GiB
    AUTH_RATE_LIMIT_MAX_ATTEMPTS: int = 20
    AUTH_RATE_LIMIT_WINDOW_SECONDS: int = 60
    LOGIN_FAILURE_MAX_ATTEMPTS: int = 5
    LOGIN_FAILURE_WINDOW_SECONDS: int = 300
    PUBLIC_SHARE_RATE_LIMIT_MAX_ATTEMPTS: int = 60
    PUBLIC_SHARE_RATE_LIMIT_WINDOW_SECONDS: int = 60
    API_RATE_LIMIT_MAX_REQUESTS: int = 300
    API_RATE_LIMIT_WINDOW_SECONDS: int = 60
    MAX_API_REQUEST_BYTES: int = 1024 * 1024  # 1 MiB for JSON/API requests

    # Phase 1 & 2 Upgrade: Google OAuth 2.0 / OIDC, Email Delivery, and View-Only Sessions
    GOOGLE_CLIENT_ID: str | None = None
    GOOGLE_CLIENT_SECRET: str | None = None
    GOOGLE_REDIRECT_URI: str | None = None
    FRONTEND_URL: str = "http://localhost:5173"

    SMTP_HOST: str | None = None
    SMTP_PORT: int = 587
    SMTP_USER: str | None = None
    SMTP_PASSWORD: str | None = None
    SMTP_FROM_EMAIL: str | None = None
    SMTP_USE_TLS: bool = True

    EMAIL_VERIFICATION_EXPIRE_MINUTES: int = 1440  # 24 hours
    PASSWORD_RESET_EXPIRE_MINUTES: int = 30
    VIEW_ONLY_SESSION_MINUTES: int = 15

    @field_validator("CORS_ORIGINS", "ALLOWED_HOSTS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> list[str]:
        """Accept either a JSON array or a comma-separated string of origins."""
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                import json

                parsed = json.loads(stripped)
                if isinstance(parsed, list):
                    return [str(item).strip() for item in parsed if str(item).strip()]
            return [origin.strip() for origin in stripped.split(",") if origin.strip()]
        raise ValueError("CORS_ORIGINS must be a list or comma-separated string")

    @field_validator("API_V1_PREFIX")
    @classmethod
    def normalize_api_prefix(cls, value: str) -> str:
        """Ensure the API prefix starts with a slash and has no trailing slash."""
        cleaned = value.strip()
        if not cleaned.startswith("/"):
            cleaned = f"/{cleaned}"
        return cleaned.rstrip("/") or "/api/v1"

    @model_validator(mode="after")
    def validate_presigned_limits(self) -> "Settings":
        """Ensure signed storage URL lifetimes remain strictly short-lived."""
        if not (1 <= self.PRESIGNED_UPLOAD_EXPIRE_SECONDS <= self.MAX_PRESIGNED_EXPIRE_SECONDS):
            raise ValueError(
                f"PRESIGNED_UPLOAD_EXPIRE_SECONDS must be between 1 and {self.MAX_PRESIGNED_EXPIRE_SECONDS}."
            )
        if not (1 <= self.PRESIGNED_DOWNLOAD_EXPIRE_SECONDS <= self.MAX_PRESIGNED_EXPIRE_SECONDS):
            raise ValueError(
                f"PRESIGNED_DOWNLOAD_EXPIRE_SECONDS must be between 1 and {self.MAX_PRESIGNED_EXPIRE_SECONDS}."
            )
        return self

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        """Enforce non-default secrets and HTTPS cookies outside local dev/test."""
        if self.COOKIE_SAMESITE == "none" and not self.COOKIE_SECURE:
            raise ValueError(
                "COOKIE_SECURE must be true when COOKIE_SAMESITE='none'."
            )
        env_lower = self.APP_ENV.strip().lower()
        if env_lower not in {"development", "test"}:
            if (
                not self.JWT_SECRET_KEY
                or self.JWT_SECRET_KEY == _DEV_DEFAULT_JWT_SECRET
                or self.JWT_SECRET_KEY.startswith("change_me")
                or len(self.JWT_SECRET_KEY) < 32
            ):
                raise ValueError(
                    "JWT_SECRET_KEY must be set to a strong >=32 char secret in non-development environments."
                )
            if not self.COOKIE_SECURE:
                raise ValueError(
                    "COOKIE_SECURE must be true in non-development environments."
                )
            if not self.CORS_ORIGINS or "*" in self.CORS_ORIGINS:
                raise ValueError(
                    "CORS_ORIGINS must specify explicit origins (wildcard '*' is forbidden)."
                )
        return self


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
