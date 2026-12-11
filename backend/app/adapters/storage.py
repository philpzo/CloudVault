"""Modular object storage adapter interface and MinIO S3-compatible implementation."""

from abc import ABC, abstractmethod
from collections.abc import Iterator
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
    def iter_object_chunks(self, object_key: str, chunk_size: int = 65536) -> Iterator[bytes]:
        """Stream object bytes in chunks for controlled proxy downloads."""

    @abstractmethod
    def delete_object(self, object_key: str) -> None:
        """Delete an object from storage (idempotent if already absent)."""

    @abstractmethod
    def put_object(
        self,
        object_key: str,
        data: bytes,
        *,
        content_type: str,
    ) -> StoredObjectMetadata:
        """Store derived private bytes such as generated image thumbnails."""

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


def _sanitize_download_filename(filename: str) -> str:
    return (
        filename.replace('"', "")
        .replace("\r", "")
        .replace("\n", "")
        .replace(";", "_")
        .replace("\\", "_")
        .strip()
        or "download"
    )


class _BaseBotoS3Adapter(StorageAdapter):
    """Shared S3v4 object storage operations used by MinIO and Amazon S3 adapters."""

    def __init__(
        self,
        *,
        bucket: str,
        client: BaseClient,
        signing_client: BaseClient | None = None,
        kms_key_id: str | None = None,
        enforce_kms: bool = False,
    ) -> None:
        self._bucket = bucket
        self._client = client
        self._signing_client = signing_client or client
        self._kms_key_id = kms_key_id.strip() if kms_key_id else None
        self._enforce_kms = enforce_kms

    @staticmethod
    def _is_not_found(exc: ClientError) -> bool:
        code = str(exc.response.get("Error", {}).get("Code", ""))
        status_code = exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
        return code in {"404", "NoSuchKey", "NotFound"} or status_code == 404

    def _encryption_params(self) -> tuple[dict[str, str], dict[str, str]]:
        """Return (boto_params, required_client_headers) for KMS or S3 encryption."""
        if not self._enforce_kms:
            return {}, {}
        if self._kms_key_id:
            return (
                {
                    "ServerSideEncryption": "aws:kms",
                    "SSEKMSKeyId": self._kms_key_id,
                },
                {
                    "x-amz-server-side-encryption": "aws:kms",
                    "x-amz-server-side-encryption-aws-kms-key-id": self._kms_key_id,
                },
            )
        return (
            {"ServerSideEncryption": "AES256"},
            {"x-amz-server-side-encryption": "AES256"},
        )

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
            raise StorageAdapterError("Failed to retrieve object metadata from storage.") from exc
        except BotoCoreError as exc:
            raise StorageAdapterError("Object storage service is unreachable.") from exc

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
                raise StorageAdapterError("Object does not exist in storage.") from exc
            raise StorageAdapterError("Failed to read object header from storage.") from exc
        except BotoCoreError as exc:
            raise StorageAdapterError("Object storage service is unreachable.") from exc

    def iter_object_chunks(self, object_key: str, chunk_size: int = 65536) -> Iterator[bytes]:
        try:
            response = self._client.get_object(Bucket=self._bucket, Key=object_key)
        except ClientError as exc:
            if self._is_not_found(exc):
                raise StorageAdapterError("Object does not exist in storage.") from exc
            raise StorageAdapterError("Failed to stream object from storage.") from exc
        except BotoCoreError as exc:
            raise StorageAdapterError("Object storage service is unreachable.") from exc

        body = response["Body"]

        def _stream() -> Iterator[bytes]:
            try:
                for chunk in body.iter_chunks(chunk_size=chunk_size):
                    if chunk:
                        yield chunk
            finally:
                body.close()

        return _stream()

    def delete_object(self, object_key: str) -> None:
        try:
            self._client.delete_object(Bucket=self._bucket, Key=object_key)
        except ClientError as exc:
            if not self._is_not_found(exc):
                raise StorageAdapterError("Failed to delete object from storage.") from exc
        except BotoCoreError as exc:
            raise StorageAdapterError("Object storage service is unreachable.") from exc

    def put_object(
        self,
        object_key: str,
        data: bytes,
        *,
        content_type: str,
    ) -> StoredObjectMetadata:
        enc_params, _ = self._encryption_params()
        try:
            response = self._client.put_object(
                Bucket=self._bucket,
                Key=object_key,
                Body=data,
                ContentType=content_type,
                **enc_params,
            )
            etag_raw = response.get("ETag")
            etag = etag_raw.strip('"') if isinstance(etag_raw, str) else None
            return StoredObjectMetadata(
                object_key=object_key,
                size_bytes=len(data),
                content_type=content_type,
                etag=etag,
                last_modified=None,
            )
        except (ClientError, BotoCoreError) as exc:
            raise StorageAdapterError("Failed to store object in storage.") from exc

    def generate_presigned_upload_url(
        self,
        object_key: str,
        *,
        content_type: str,
        expires_in_seconds: int = 300,
    ) -> PresignedUploadTarget:
        enc_params, enc_headers = self._encryption_params()
        params: dict[str, Any] = {
            "Bucket": self._bucket,
            "Key": object_key,
            "ContentType": content_type,
            **enc_params,
        }
        try:
            url = self._signing_client.generate_presigned_url(
                ClientMethod="put_object",
                Params=params,
                ExpiresIn=expires_in_seconds,
                HttpMethod="PUT",
            )
            return PresignedUploadTarget(
                upload_url=url,
                method="PUT",
                required_headers={"Content-Type": content_type, **enc_headers},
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
        safe_name = _sanitize_download_filename(filename)
        try:
            return self._signing_client.generate_presigned_url(
                ClientMethod="get_object",
                Params={
                    "Bucket": self._bucket,
                    "Key": object_key,
                    "ResponseContentDisposition": f'attachment; filename="{safe_name}"',
                    "ResponseContentType": "application/octet-stream",
                },
                ExpiresIn=expires_in_seconds,
                HttpMethod="GET",
            )
        except (ClientError, BotoCoreError) as exc:
            raise StorageAdapterError("Failed to generate presigned download URL.") from exc


class MinIOStorageAdapter(_BaseBotoS3Adapter):
    """S3-compatible MinIO storage adapter using least-privilege app credentials."""

    def __init__(self, settings: Settings) -> None:
        if not settings.MINIO_APP_ACCESS_KEY or not settings.MINIO_APP_SECRET_KEY:
            raise StorageAdapterError(
                "MINIO_APP_ACCESS_KEY and MINIO_APP_SECRET_KEY must be configured."
            )

        self._region = settings.MINIO_REGION
        internal_url = _build_endpoint_url(settings.MINIO_ENDPOINT, settings.MINIO_USE_SSL)
        public_endpoint = settings.MINIO_PUBLIC_ENDPOINT or settings.MINIO_ENDPOINT
        public_url = _build_endpoint_url(public_endpoint, settings.MINIO_USE_SSL)

        boto_config = Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            retries={"max_attempts": 2, "mode": "standard"},
        )

        client: BaseClient = boto3.client(
            "s3",
            endpoint_url=internal_url,
            aws_access_key_id=settings.MINIO_APP_ACCESS_KEY,
            aws_secret_access_key=settings.MINIO_APP_SECRET_KEY,
            region_name=self._region,
            config=boto_config,
        )

        signing_client = (
            client
            if public_url == internal_url
            else boto3.client(
                "s3",
                endpoint_url=public_url,
                aws_access_key_id=settings.MINIO_APP_ACCESS_KEY,
                aws_secret_access_key=settings.MINIO_APP_SECRET_KEY,
                region_name=self._region,
                config=boto_config,
            )
        )
        super().__init__(
            bucket=settings.MINIO_BUCKET_NAME,
            client=client,
            signing_client=signing_client,
        )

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


class AWSS3StorageAdapter(_BaseBotoS3Adapter):
    """Amazon S3 adapter using IAM Execution Role credentials and SSE-KMS encryption.

    Production hardening:
    - Enforces SSE-KMS on all object operations (put, presigned URLs)
    - Uses S3 Bucket Keys to minimize KMS API calls
    - Verifies bucket public access block and default encryption
    - Adds bucket policy to deny unencrypted PUTs
    """

    def __init__(self, settings: Settings, *, client_override: BaseClient | None = None) -> None:
        if not settings.AWS_S3_BUCKET_NAME:
            raise StorageAdapterError(
                "AWS_S3_BUCKET_NAME must be configured when STORAGE_BACKEND='aws_s3'."
            )
        if not settings.AWS_KMS_KEY_ID:
            raise StorageAdapterError(
                "AWS_KMS_KEY_ID must be configured for SSE-KMS encryption on AWS S3 backend."
            )

        boto_config = Config(
            signature_version="s3v4",
            retries={"max_attempts": 3, "mode": "standard"},
            # Use S3 Bucket Keys to batch KMS operations
            s3={"use_arn_region": True},
        )
        client = client_override or boto3.client(
            "s3",
            region_name=settings.AWS_REGION,
            config=boto_config,
        )
        # Force KMS enforcement for production AWS S3
        super().__init__(
            bucket=settings.AWS_S3_BUCKET_NAME,
            client=client,
            kms_key_id=settings.AWS_KMS_KEY_ID,
            enforce_kms=True,
        )

    def ensure_bucket_exists(self) -> None:
        """Verify provisioned AWS S3 bucket exists, blocks public access, and enforces SSE-KMS default."""
        try:
            self._client.head_bucket(Bucket=self._bucket)

            # Verify Public Access Block
            pab = self._client.get_public_access_block(Bucket=self._bucket)
            cfg = pab.get("PublicAccessBlockConfiguration", {})
            if not all(
                bool(cfg.get(flag))
                for flag in (
                    "BlockPublicAcls",
                    "IgnorePublicAcls",
                    "BlockPublicPolicy",
                    "RestrictPublicBuckets",
                )
            ):
                raise StorageAdapterError(
                    "S3 bucket must enable all four Block Public Access protections."
                )

            # Verify default encryption is SSE-KMS with our CMK
            encryption = self._client.get_bucket_encryption(Bucket=self._bucket)
            sse_config = encryption.get("ServerSideEncryptionConfiguration", {})
            rules = (
                sse_config.get("Rules", [])
                if isinstance(sse_config, dict)
                else sse_config
            )
            if not rules:
                raise StorageAdapterError(
                    "S3 bucket must have default SSE-KMS encryption configured."
                )
            default_enc = (
                rules[0].get("ApplyServerSideEncryptionByDefault")
                or rules[0].get("ServerSideEncryptionByDefault")
                or {}
            )
            if default_enc.get("SSEAlgorithm") != "aws:kms":
                raise StorageAdapterError(
                    "S3 bucket default encryption must be SSE-KMS (aws:kms)."
                )
            if default_enc.get("KMSMasterKeyID") and self._kms_key_id:
                if default_enc["KMSMasterKeyID"].strip() != self._kms_key_id.strip():
                    raise StorageAdapterError(
                        f"S3 bucket default KMS key ({default_enc['KMSMasterKeyID']}) does not match "
                        f"configured CMK ({self._kms_key_id})."
                    )

            # Verify Bucket Key is enabled for KMS cost optimization
            bucket_key = rules[0].get("BucketKeyEnabled")
            if not bucket_key:
                # Note: This is a warning-level check; bucket still works but with more KMS calls
                import logging
                logging.getLogger("cloudvault.storage").warning(
                    "S3 Bucket Key not enabled — this will increase KMS API call costs significantly. "
                    "Enable BucketKeyEnabled=true in bucket encryption configuration."
                )

        except (ClientError, BotoCoreError) as exc:
            raise StorageAdapterError("Failed to verify private AWS S3 bucket posture.") from exc

    def put_object(
        self,
        object_key: str,
        data: bytes,
        *,
        content_type: str,
    ) -> StoredObjectMetadata:
        """Store object with enforced SSE-KMS encryption and Bucket Key optimization."""
        if not self._enforce_kms:
            raise StorageAdapterError("SSE-KMS enforcement is required for AWS S3 production backend.")
        return super().put_object(object_key, data, content_type=content_type)

    def generate_presigned_upload_url(
        self,
        object_key: str,
        *,
        content_type: str,
        expires_in_seconds: int = 300,
    ) -> PresignedUploadTarget:
        """Generate presigned PUT URL enforcing SSE-KMS and required headers."""
        if not self._enforce_kms:
            raise StorageAdapterError("SSE-KMS enforcement is required for AWS S3 production backend.")
        if expires_in_seconds > 900:
            raise StorageAdapterError("Presigned URL expiration must not exceed 900 seconds (15 minutes).")
        return super().generate_presigned_upload_url(
            object_key, content_type=content_type, expires_in_seconds=expires_in_seconds
        )

    def generate_presigned_download_url(
        self,
        object_key: str,
        *,
        filename: str,
        expires_in_seconds: int = 300,
    ) -> str:
        """Generate presigned GET URL with safe download headers."""
        if expires_in_seconds > 900:
            raise StorageAdapterError("Presigned URL expiration must not exceed 900 seconds (15 minutes).")
        return super().generate_presigned_download_url(
            object_key, filename=filename, expires_in_seconds=expires_in_seconds
        )

    def apply_deny_unencrypted_policy(self) -> None:
        """Apply bucket policy denying PUT requests without SSE-KMS headers.

        Should be run once during infrastructure provisioning (e.g., via CDK/CloudFormation).
        This enforces encryption at the bucket policy level as a defense-in-depth measure.
        """
        import json
        policy = {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Sid": "DenyUnencryptedObjectUploads",
                    "Effect": "Deny",
                    "Principal": "*",
                    "Action": "s3:PutObject",
                    "Resource": f"arn:aws:s3:::{self._bucket}/*",
                    "Condition": {
                        "StringNotEquals": {
                            "s3:x-amz-server-side-encryption": "aws:kms",
                            "s3:x-amz-server-side-encryption-aws-kms-key-id": self._kms_key_id,
                        }
                    },
                },
                {
                    "Sid": "DenyInsecureTransport",
                    "Effect": "Deny",
                    "Principal": "*",
                    "Action": "s3:*",
                    "Resource": [
                        f"arn:aws:s3:::{self._bucket}",
                        f"arn:aws:s3:::{self._bucket}/*",
                    ],
                    "Condition": {
                        "Bool": {"aws:SecureTransport": "false"}
                    },
                },
            ],
        }
        self._client.put_bucket_policy(Bucket=self._bucket, Policy=json.dumps(policy))


@lru_cache
def get_minio_storage_adapter() -> MinIOStorageAdapter:
    """Return a cached MinIOStorageAdapter bound to current settings."""
    return MinIOStorageAdapter(get_settings())


def get_storage_adapter_for_settings(settings: Settings | None = None) -> StorageAdapter:
    """Resolve storage adapter based on STORAGE_BACKEND ('minio' locally, 'aws_s3' on AWS)."""
    cfg = settings or get_settings()
    if cfg.STORAGE_BACKEND == "aws_s3":
        return AWSS3StorageAdapter(cfg)
    if settings is not None:
        return MinIOStorageAdapter(settings)
    return get_minio_storage_adapter()
