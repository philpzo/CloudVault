# CloudVault — Local Setup & Execution Guide (v1.0.0)

This guide covers setting up, configuring, running, and troubleshooting the complete **CloudVault Local Release (Modules 1–10)** on Windows 11 (PowerShell) or Linux/macOS.

---

## Prerequisites

- **Node.js** (LTS 20+ or 22+) & **npm**
- **Python** (3.11 – 3.13 recommended)
- **Docker** & **Docker Compose v2** (`docker compose`)
- **Git**

---

## 1. Environment Configuration

From the repository root:

```powershell
Copy-Item .env.example .env
```

Review `.env` and set strong local credentials and runtime settings:
- **Application:** `APP_NAME=CloudVault`, `APP_ENV=development`, `APP_VERSION=1.0.0`, `CORS_ORIGINS=["http://localhost:5173","http://127.0.0.1:5173"]`
- **Database:** `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `DATABASE_URL`
- **Object Storage:** `MINIO_ENDPOINT`, `MINIO_PUBLIC_ENDPOINT`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `MINIO_APP_ACCESS_KEY`, `MINIO_APP_SECRET_KEY`, `MINIO_BUCKET_NAME=cloudvault-private`, `MINIO_USE_SSL=false`
- **Authentication & Rate Limits:** `JWT_SECRET_KEY` (32+ chars), `ACCESS_TOKEN_EXPIRE_MINUTES=15`, `REFRESH_TOKEN_EXPIRE_DAYS=7`, `COOKIE_SECURE=false`, `AUTH_RATE_LIMIT_MAX_ATTEMPTS=20`, `LOGIN_FAILURE_MAX_ATTEMPTS=5`, `PUBLIC_SHARE_RATE_LIMIT_MAX_ATTEMPTS=60`, `API_RATE_LIMIT_MAX_REQUESTS=300`, `MAX_API_REQUEST_BYTES=1048576`
- **Redis & Celery:** `REDIS_PASSWORD`, `REDIS_URL`, `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND`, `CELERY_TASK_ALWAYS_EAGER=false`, `THUMBNAIL_MAX_SIZE=256`
- **Malware Scanning:** `CLAMAV_ENABLED=false`, `CLAMAV_HOST=localhost`, `CLAMAV_PORT=3310`, `CLAMAV_COMMAND=clamscan`

> **Important:** `.env` is ignored by Git. Never commit `.env` or real secrets.

---

## 2. Infrastructure (PostgreSQL, MinIO, Redis)

### Validate Compose Configuration
```powershell
docker compose --env-file .env -f infrastructure/docker-compose.yml config
```

### Start Services
```powershell
docker compose --env-file .env -f infrastructure/docker-compose.yml up -d
```

This starts:
- `cloudvault-postgres` (PostgreSQL 16) on `localhost:5432`
- `cloudvault-minio` (MinIO S3 API on `localhost:9000`, Console on `localhost:9001`)
- `cloudvault-redis` (Redis 7) on `localhost:6379`
- `cloudvault-minio-init` (one-shot initialization container that creates the private `cloudvault-private` bucket with anonymous access disabled)

### Check Container Health
```powershell
docker compose --env-file .env -f infrastructure/docker-compose.yml ps
```

### Manual Bucket Initialization (Optional)
If you need to re-run private bucket provisioning manually using the MinIO client (`mc`) or Dockerized `mc`:

- **PowerShell:**
  ```powershell
  .\infrastructure\scripts\init-minio.ps1
  ```
- **Bash (Linux/macOS/WSL):**
  ```bash
  ./infrastructure/scripts/init-minio.sh
  ```

### Stop Services
```powershell
docker compose --env-file .env -f infrastructure/docker-compose.yml down
```
*(Add `-v` only if you want to delete persistent named volumes.)*

---

## 3. Backend (FastAPI)

### Install Dependencies & Apply Migrations
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
```

*(On macOS/Linux: `source .venv/bin/activate`. Ensure PostgreSQL is running and `DATABASE_URL` is set in `.env` before running `alembic upgrade head`.)*

### Start Development Server
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### Run Backend Tests
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pytest -v
```

### Run Celery Background Worker & Beat (Module 8)
On Windows development machines, run Celery with `--pool=solo`:
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
celery -A app.workers.celery_app:celery_app worker --loglevel=info --pool=solo
# In a second terminal (optional periodic maintenance):
celery -A app.workers.celery_app:celery_app beat --loglevel=info
```
Or start both containers with Docker Compose (`infrastructure/docker-compose.yml` -> `celery-worker`, `celery-beat`).

### ClamAV Malware Scanner Installation & Configuration (Missing Dependency Notice)
ClamAV is **not installed** in the default Windows development workspace (`clamscan` / `clamd` not bundled). When ClamAV is missing or `CLAMAV_ENABLED=false`, CloudVault sets `scan_status = "unavailable"` and **never** falsely marks uploaded files as `"clean"`.

To enable real malware scanning:
1. **Option A — Docker (`clamav/clamav:stable` sidecar, recommended on Windows 11):**
   ```powershell
   docker compose --env-file .env -f infrastructure/docker-compose.yml --profile malware-scan up -d clamav celery-worker
   ```
   Then set in `.env`:
   ```env
   CLAMAV_ENABLED=true
   CLAMAV_HOST=clamav   # or localhost if running FastAPI/Celery outside Docker
   CLAMAV_PORT=3310
   ```
2. **Option B — Native ClamAV (`clamscan` CLI):**
   Install ClamAV for Windows/Linux (`winget install ClamAV.ClamAV` or `apt install clamav clamav-daemon`), run `freshclam` to download virus definitions, ensure `clamscan` is on `PATH`, and set:
   ```env
   CLAMAV_ENABLED=true
   CLAMAV_COMMAND=clamscan
   ```

---

## 4. Frontend (React + Vite + TypeScript)

### Install Dependencies
```powershell
cd frontend
npm install
```

### Start Development Server
```powershell
cd frontend
npm run dev
```

### Run Frontend Tests & Typecheck / Build
```powershell
cd frontend
npm test
npm run build
```

---

## 5. Local Service URLs

| Service | URL | Notes |
|---|---|---|
| Frontend Web App | `http://localhost:5173` | Landing page & App shell routes |
| Backend API (Health) | `http://localhost:8000/api/v1/health` | Returns `{"status": "healthy", "application": "CloudVault"}` |
| Backend Swagger Docs | `http://localhost:8000/docs` | OpenAPI interactive documentation |
| Backend ReDoc | `http://localhost:8000/redoc` | Alternative OpenAPI reference |
| MinIO Web Console | `http://localhost:9001` | Login with `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` |
| MinIO S3 Endpoint | `http://localhost:9000` | Private bucket `cloudvault-private` (no public access) |
| PostgreSQL | `localhost:5432` | Database `cloudvault` |
| Redis | `localhost:6379` | Authenticated with `REDIS_PASSWORD` |

---

## 6. Troubleshooting Guide

- **`alembic upgrade head` fails to connect to PostgreSQL:** Verify `cloudvault-postgres` is healthy (`docker compose ps`), check `.env` exists in the repo root, and confirm `POSTGRES_PASSWORD` matches the password in `DATABASE_URL`.
- **Direct browser upload to MinIO fails (`403` / CORS error):** Ensure `MINIO_API_CORS_ALLOW_ORIGIN` includes `http://localhost:5173`, `MINIO_PUBLIC_ENDPOINT=localhost:9000` is reachable from the browser, and `minio-init` created `cloudvault-app-service` with `infrastructure/minio/cloudvault-app-policy.json`.
- **Celery tasks stay `unavailable` or `queued`:** Ensure `cloudvault-redis` is running and start the worker with `celery -A app.workers.celery_app:celery_app worker --loglevel=info --pool=solo` on Windows.
- **ClamAV badge displays `Scan Unavailable`:** ClamAV is optional in local development and is not bundled natively on Windows. Files are intentionally never marked `"clean"` unless `CLAMAV_ENABLED=true` and `clamd`/`clamscan` completes scanning. Run `--profile malware-scan up -d clamav` in Docker Compose to activate scanning.
- **`npm` / Vite proxy or API CORS failure:** Verify `VITE_API_BASE_URL=http://localhost:8000/api/v1` and that `CORS_ORIGINS` contains your frontend origin (`http://localhost:5173`).
