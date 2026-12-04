"""Modular object storage adapter interface and MinIO S3-compatible implementation."""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from functools import lru_cache
from typing import Any

import boto3
from botocore.client import BaseClient
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import Settings, get_settings


class StorageAdapterError(RuntimeError):
    """Raised when an object storage operation fails unexpectedly."""


@dataclass(frozen=True, slots=True)
class StoredObjectMetadata:
    """Authoritative metadata returned directly by object storage."""

    object_key: str
    size_bytes: int
    content_type: str | None
    etag: str | None
    last_modified: datetime | None


@dataclass(frozen=True, slots=True)
class PresignedUploadTarget:
    """Short-lived signed upload target returned to clients."""

    upload_url: str
    method: str
    required_headers: dict[str, str]
    expires_in_seconds: int


class StorageAdapter(ABC):
    """Abstract storage contract supporting MinIO locally and AWS S3 in future phases."""

    @abstractmethod
    def ensure_bucket_exists(self) -> None:
        """Create the private bucket if missing and verify private access posture."""

    @abstractmethod
    def object_exists(self, object_key: str) -> bool:
        """Return True if the object exists in storage."""

    @abstractmethod
    def get_object_metadata(self, object_key: str) -> StoredObjectMetadata | None:
        """Retrieve authoritative object metadata, or None if not found."""

    @abstractmethod
    def read_object_prefix(self, object_key: str, num_bytes: int = 32) -> bytes:
        """Read leading bytes of a stored object for server-side signature checks."""

    @abstractmethod
    def delete_object(self, object_key: str) -> None:
        """Delete an object from storage (idempotent if already absent)."""

    @abstractmethod
    def generate_presigned_upload_url(
        self,
        object_key: str,
        *,
        content_type: str,
        expires_in_seconds: int = 300,
    ) -> PresignedUploadTarget:
        """Generate a short-lived signed PUT URL for direct browser-to-storage upload."""

    @abstractmethod
    def generate_presigned_download_url(
        self,
        object_key: str,
        *,
        filename: str,
        expires_in_seconds: int = 300,
    ) -> str:
        """Generate a short-lived signed GET URL for private object download."""


def _build_endpoint_url(endpoint: str, use_ssl: bool) -> str:
    cleaned = endpoint.strip()
    if cleaned.startswith("http://") or cleaned.startswith("https://"):
        return cleaned
    scheme = "https" if use_ssl else "http"
    return f"{scheme}://{cleaned}"


class MinIOStorageAdapter(StorageAdapter):
    """S3-compatible MinIO storage adapter using least-privilege app credentials."""

    def __init__(self, settings: Settings) -> None:
        if not settings.MINIO_APP_ACCESS_KEY or not settings.MINIO_APP_SECRET_KEY:
            raise StorageAdapterError(
                "MINIO_APP_ACCESS_KEY and MINIO_APP_SECRET_KEY must be configured."
            )

        self._bucket = settings.MINIO_BUCKET_NAME
        self._region = settings.MINIO_REGION
        internal_url = _build_endpoint_url(settings.MINIO_ENDPOINT, settings.MINIO_USE_SSL)
        public_endpoint = settings.MINIO_PUBLIC_ENDPOINT or settings.MINIO_ENDPOINT
        public_url = _build_endpoint_url(public_endpoint, settings.MINIO_USE_SSL)

        boto_config = Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            retries={"max_attempts": 2, "mode": "standard"},
        )

        self._client: BaseClient = boto3.client(
            "s3",
            endpoint_url=internal_url,
            aws_access_key_id=settings.MINIO_APP_ACCESS_KEY,
            aws_secret_access_key=settings.MINIO_APP_SECRET_KEY,
            region_name=self._region,
            config=boto_config,
        )

        if public_url == internal_url:
            self._signing_client = self._client
        else:
            self._signing_client = boto3.client(
                "s3",
                endpoint_url=public_url,
                aws_access_key_id=settings.MINIO_APP_ACCESS_KEY,
                aws_secret_access_key=settings.MINIO_APP_SECRET_KEY,
                region_name=self._region,
                config=boto_config,
            )

    @staticmethod
    def _is_not_found(exc: ClientError) -> bool:
        code = str(exc.response.get("Error", {}).get("Code", ""))
        status_code = exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
        return code in {"404", "NoSuchKey", "NotFound"} or status_code == 404

    def ensure_bucket_exists(self) -> None:
        try:
            self._client.head_bucket(Bucket=self._bucket)
        except ClientError as exc:
            if not self._is_not_found(exc):
                raise StorageAdapterError("Failed to inspect MinIO bucket.") from exc
            try:
                self._client.create_bucket(Bucket=self._bucket)
            except (ClientError, BotoCoreError) as create_exc:
                raise StorageAdapterError("Failed to initialize MinIO bucket.") from create_exc
        except BotoCoreError as exc:
            raise StorageAdapterError("MinIO storage service is unreachable.") from exc

    def object_exists(self, object_key: str) -> bool:
        return self.get_object_metadata(object_key) is not None

    def get_object_metadata(self, object_key: str) -> StoredObjectMetadata | None:
        try:
            response: dict[str, Any] = self._client.head_object(
                Bucket=self._bucket,
                Key=object_key,
            )
            etag_raw = response.get("ETag")
            etag = etag_raw.strip('"') if isinstance(etag_raw, str) else None
            return StoredObjectMetadata(
                object_key=object_key,
                size_bytes=int(response.get("ContentLength", 0)),
                content_type=response.get("ContentType"),
                etag=etag,
                last_modified=response.get("LastModified"),
            )
        except ClientError as exc:
            if self._is_not_found(exc):
                return None
            raise StorageAdapterError("Failed to retrieve object metadata from MinIO.") from exc
        except BotoCoreError as exc:
            raise StorageAdapterError("MinIO storage service is unreachable.") from exc

    def read_object_prefix(self, object_key: str, num_bytes: int = 32) -> bytes:
        if num_bytes <= 0:
            return b""
        try:
            response = self._client.get_object(
                Bucket=self._bucket,
                Key=object_key,
                Range=f"bytes=0-{num_bytes - 1}",
            )
            body = response["Body"]
            try:
                return body.read(num_bytes)
            finally:
                body.close()
        except ClientError as exc:
            if self._is_not_found(exc):
                raise StorageAdapterError("Object does not exist in MinIO.") from exc
            raise StorageAdapterError("Failed to read object header from MinIO.") from exc
        except BotoCoreError as exc:
            raise StorageAdapterError("MinIO storage service is unreachable.") from exc

    def delete_object(self, object_key: str) -> None:
        try:
            self._client.delete_object(Bucket=self._bucket, Key=object_key)
        except ClientError as exc:
            if not self._is_not_found(exc):
                raise StorageAdapterError("Failed to delete object from MinIO.") from exc
        except BotoCoreError as exc:
            raise StorageAdapterError("MinIO storage service is unreachable.") from exc

    def generate_presigned_upload_url(
        self,
        object_key: str,
        *,
        content_type: str,
        expires_in_seconds: int = 300,
    ) -> PresignedUploadTarget:
        try:
            url = self._signing_client.generate_presigned_url(
                ClientMethod="put_object",
                Params={
                    "Bucket": self._bucket,
                    "Key": object_key,
                    "ContentType": content_type,
                },
                ExpiresIn=expires_in_seconds,
                HttpMethod="PUT",
            )
            return PresignedUploadTarget(
                upload_url=url,
                method="PUT",
                required_headers={"Content-Type": content_type},
                expires_in_seconds=expires_in_seconds,
            )
        except (ClientError, BotoCoreError) as exc:
            raise StorageAdapterError("Failed to generate presigned upload URL.") from exc

    def generate_presigned_download_url(
        self,
        object_key: str,
        *,
        filename: str,
        expires_in_seconds: int = 300,
    ) -> str:
        safe_name = filename.replace('"', "")
        try:
            return self._signing_client.generate_presigned_url(
                ClientMethod="get_object",
                Params={
                    "Bucket": self._bucket,
                    "Key": object_key,
                    "ResponseContentDisposition": f'attachment; filename="{safe_name}"',
                },
                ExpiresIn=expires_in_seconds,
                HttpMethod="GET",
            )
        except (ClientError, BotoCoreError) as exc:
            raise StorageAdapterError("Failed to generate presigned download URL.") from exc


@lru_cache
def get_minio_storage_adapter() -> MinIOStorageAdapter:
    """Return a cached MinIOStorageAdapter bound to current settings."""
    return MinIOStorageAdapter(get_settings())
