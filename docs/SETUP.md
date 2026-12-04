# CloudVault — Local Setup & Execution Guide

This guide covers setting up and running **Module 1** locally on Windows (PowerShell) or Linux/macOS.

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

Review `.env` and set strong local credentials for:
- `POSTGRES_PASSWORD` (and matching password inside `DATABASE_URL`)
- `MINIO_ROOT_PASSWORD` (administrator credential for MinIO console & `minio-init`)
- `MINIO_APP_ACCESS_KEY` & `MINIO_APP_SECRET_KEY` (least-privilege S3 app credential scoped to `cloudvault-private` via `infrastructure/minio/cloudvault-app-policy.json`)
- `REDIS_PASSWORD` (and matching password inside `REDIS_URL`)
- `JWT_SECRET_KEY` (32+ character secret)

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
