"""Infrastructure adapters package (MinIO S3 locally; AWS S3 in future phases)."""

from app.adapters.storage import (
    MinIOStorageAdapter,
    PresignedUploadTarget,
    StorageAdapter,
    StorageAdapterError,
    StoredObjectMetadata,
    get_minio_storage_adapter,
)

__all__ = [
    "MinIOStorageAdapter",
    "PresignedUploadTarget",
    "StorageAdapter",
    "StorageAdapterError",
    "StoredObjectMetadata",
    "get_minio_storage_adapter",
]
