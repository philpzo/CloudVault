# CloudVault — Operations Runbook

## 1. Service Inventory & Ports

### Local Development (`infrastructure/docker-compose.yml` + Host Processes)
| Component | Port / Endpoint | Health Check |
|---|---|---|
| Frontend Web App (Vite) | `http://localhost:5173` | HTTP `200` |
| Backend API (FastAPI / Uvicorn) | `http://localhost:8000` | `GET /api/v1/health`, `GET /api/v1/health/db` |
| PostgreSQL 16 (`cloudvault-postgres`) | `localhost:15432` (container `5432`) | `pg_isready` |
| Redis 7 (`cloudvault-redis`) | `localhost:16379` (container `6379`) | `redis-cli ping` |
| SILO S3 Storage (`cloudvault-minio`) | `localhost:19000` (API), `localhost:19001` (console) | `silo healthcheck ready` |
| Celery Worker (`cloudvault-celery-worker`) | Internal queue consumer | `GET /api/v1/jobs/worker-status` |
| Celery Beat (`cloudvault-celery-beat`) | Internal periodic scheduler | Container logs (`beat: Starting...`) |

> **Important Coexistence Rule:** Never stop or alter `philpzo-*` containers (`5432`, `6379`, `9000`, `9001`). CloudVault uses dedicated ports (`15432`, `16379`, `19000`, `19001`) and dedicated Docker volumes (`cloudvault_postgres_data`, `cloudvault_minio_data`, `cloudvault_redis_data`).

---

## 2. Routine Operations

### Start / Stop Local Infrastructure
```powershell
docker compose --env-file .env -f infrastructure/docker-compose.yml up -d
docker compose --env-file .env -f infrastructure/docker-compose.yml ps
```

### Run Database Migrations
```powershell
cd backend
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m alembic upgrade head
```

### Inspect Logs
```powershell
docker logs --tail 100 cloudvault-celery-worker
docker logs --tail 100 cloudvault-celery-beat
docker logs --tail 100 cloudvault-postgres
docker logs --tail 100 cloudvault-redis
docker logs --tail 100 cloudvault-minio
```

### Run Manual Maintenance / Storage Reconciliation
- Via authenticated API: `POST /api/v1/jobs/maintenance/run`
- Or inspect worker/scanner reachability: `GET /api/v1/jobs/worker-status`

---

## 3. Backups & Recovery

### PostgreSQL Backup (`infrastructure/scripts/backup-postgres.sh`)
```bash
./infrastructure/scripts/backup-postgres.sh /var/backups/cloudvault 14
```
Restore example:
```bash
gunzip -c /var/backups/cloudvault/cloudvault_YYYYMMDDTHHMMSSZ.sql.gz | docker exec -i cloudvault-prod-postgres psql -U cloudvault_app -d cloudvault
```

### Object Storage Durability
- `cloudvault-private` enables object versioning (`mc version enable`).
- In AWS S3 production (`infrastructure/aws/template.yaml`), `VersioningConfiguration: Enabled` + SSE-KMS + Block Public Access are configured.

---

## 4. Incident Response Quick Actions

1. **Suspected Compromised Share Link:** Revoke immediately via Sharing UI or `DELETE /api/v1/shares/{share_id}` (enforces `410 Gone` on next request).
2. **Malware / Infected Upload Finding:** File is quarantined (`status="quarantined"`, `scan_status="infected"`), blocking owner downloads, share creation, public share downloads (`403`), and thumbnails (`403`). Delete permanently via `DELETE /api/v1/files/{file_id}`.
3. **Suspected Token / Credential Compromise:** Rotate `JWT_SECRET_KEY` (invalidates all active access tokens immediately), revoke `refresh_sessions` in PostgreSQL (`UPDATE refresh_sessions SET revoked_at = NOW() WHERE revoked_at IS NULL`), and rotate storage/DB passwords.
4. **Celery Worker Offline:** Check `docker logs cloudvault-celery-worker` and Redis health. Newly uploaded files remain safely in `scan_status="unavailable"` (if broker down) or `pending` (if queued); once worker recovers, trigger `POST /api/v1/files/{file_id}/reprocess`.
