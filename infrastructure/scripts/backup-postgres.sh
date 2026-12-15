#!/usr/bin/env bash
set -euo pipefail

# Automated compressed PostgreSQL backup for CloudVault.
# Usage: ./backup-postgres.sh [backup_dir] [retention_days]

BACKUP_DIR="${1:-./backups/postgres}"
RETENTION_DAYS="${2:-14}"
CONTAINER_NAME="${POSTGRES_CONTAINER:-cloudvault-prod-postgres}"
DB_NAME="${POSTGRES_DB:-cloudvault}"
DB_USER="${POSTGRES_USER:-cloudvault_app}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/cloudvault_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"
docker exec "${CONTAINER_NAME}" pg_dump -U "${DB_USER}" -d "${DB_NAME}" --clean --if-exists --no-owner | gzip -9 > "${OUT_FILE}"

# Prune backups older than RETENTION_DAYS
find "${BACKUP_DIR}" -type f -name "cloudvault_*.sql.gz" -mtime +"${RETENTION_DAYS}" -delete

echo "Backup written: ${OUT_FILE}"
