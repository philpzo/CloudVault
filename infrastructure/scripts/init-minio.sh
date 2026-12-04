#!/usr/bin/env bash
# ==============================================================================
# CloudVault — Manual Private MinIO Bucket & Least-Privilege App User Init (Bash)
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
ENV_FILE="${ROOT_DIR}/.env"
POLICY_FILE="${ROOT_DIR}/infrastructure/minio/cloudvault-app-policy.json"

if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
  set +a
fi

MINIO_ROOT_USER="${MINIO_ROOT_USER:?MINIO_ROOT_USER must be set in environment or .env}"
MINIO_ROOT_PASSWORD="${MINIO_ROOT_PASSWORD:?MINIO_ROOT_PASSWORD must be set in environment or .env}"
MINIO_APP_ACCESS_KEY="${MINIO_APP_ACCESS_KEY:?MINIO_APP_ACCESS_KEY must be set in environment or .env}"
MINIO_APP_SECRET_KEY="${MINIO_APP_SECRET_KEY:?MINIO_APP_SECRET_KEY must be set in environment or .env}"
MINIO_BUCKET_NAME="${MINIO_BUCKET_NAME:-cloudvault-private}"

docker run --rm \
  --network cloudvault_network \
  -v "${POLICY_FILE}:/tmp/cloudvault-app-policy.json:ro" \
  --entrypoint /bin/sh \
  minio/mc:RELEASE.2025-02-15T10-36-16Z \
  -c "
    mc alias set cloudvault http://minio:9000 '${MINIO_ROOT_USER}' '${MINIO_ROOT_PASSWORD}' &&
    mc mb --ignore-existing cloudvault/'${MINIO_BUCKET_NAME}' &&
    mc anonymous set none cloudvault/'${MINIO_BUCKET_NAME}' &&
    mc version enable cloudvault/'${MINIO_BUCKET_NAME}' &&
    mc admin user add cloudvault '${MINIO_APP_ACCESS_KEY}' '${MINIO_APP_SECRET_KEY}' &&
    mc admin policy create cloudvault cloudvault-app-policy /tmp/cloudvault-app-policy.json &&
    mc admin policy attach cloudvault cloudvault-app-policy --user '${MINIO_APP_ACCESS_KEY}'
  "

echo "Verified private MinIO bucket (${MINIO_BUCKET_NAME}) and app user (${MINIO_APP_ACCESS_KEY})"
