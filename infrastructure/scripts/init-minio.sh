#!/usr/bin/env bash
# ==============================================================================
# CloudVault — Manual Private MinIO Bucket Initialization (Bash)
# Ensures the local S3-compatible bucket exists with private access (no public policy).
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
ENV_FILE="${ROOT_DIR}/.env"

if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
  set +a
fi

MINIO_ROOT_USER="${MINIO_ROOT_USER:?MINIO_ROOT_USER must be set in environment or .env}"
MINIO_ROOT_PASSWORD="${MINIO_ROOT_PASSWORD:?MINIO_ROOT_PASSWORD must be set in environment or .env}"
MINIO_BUCKET_NAME="${MINIO_BUCKET_NAME:-cloudvault-private}"

docker run --rm \
  --network cloudvault_network \
  --entrypoint /bin/sh \
  minio/mc:RELEASE.2025-02-15T10-36-16Z \
  -c "
    mc alias set cloudvault http://minio:9000 '${MINIO_ROOT_USER}' '${MINIO_ROOT_PASSWORD}' &&
    mc mb --ignore-existing cloudvault/'${MINIO_BUCKET_NAME}' &&
    mc anonymous set none cloudvault/'${MINIO_BUCKET_NAME}' &&
    mc version enable cloudvault/'${MINIO_BUCKET_NAME}'
  "

echo "Verified private MinIO bucket: ${MINIO_BUCKET_NAME} (anonymous access: none)"
