# CloudVault

> **CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System**  
> *Your Files. Your Control. Your Secure Cloud.*

**Developer:** Sujan S  
**Release:** v1.0.0 — Full Local Development Release (Modules 1–10)  
**Target Deployment Scope:** Local-First Development Release (AWS S3 / KMS deployment deferred to future cloud modules)

---

## Overview

CloudVault is a full-stack cloud file storage and sharing platform engineered with deny-by-default zero-trust authorization, private MinIO S3-compatible object storage, expiring/revocable share links, live database analytics, tamper-evident audit logging, asynchronous Celery processing, and defense-in-depth HTTP/auth hardening.

### Core Capabilities Implemented (Modules 1–10)
- **Authentication & Session Governance:** Argon2id password hashing, short-lived HS256 JWT access tokens (React memory-only), rotating SHA-256 hashed `HttpOnly` refresh cookies with reuse detection, double-submit `X-CSRF-Token`, per-IP throttling, and per-account brute-force lockout (`429`).
- **Private Object Storage (`MinIO`):** Private `cloudvault-private` bucket (`anonymous=none`), separate root admin & least-privilege app IAM policy, short-lived S3v4 presigned PUT/GET URLs, server-side byte size + magic-byte signature verification, and SHA-256 checksums.
- **File & Folder Manager:** Paginated search, category/type filtering, multi-column sorting, grid & list views, nested folders, breadcrumb trails, circular relationship prevention, rename/move actions, and quota-safe deletes.
- **Zero-Trust Authorization & Controlled Sharing:** Deny-by-default permission service (`read`, `upload`, `download`, `rename`, `move`, `delete`, `share`), `404` IDOR concealment, explicit resource grants/revocations, CSPRNG SHA-256 hashed share tokens, expiry enforcement, immediate revocation, optional recipient email restrictions, and proxy streaming downloads (`Content-Disposition: attachment`, `Cache-Control: no-store`).
- **Dashboard Analytics & Audit Logs:** Live PostgreSQL metrics (`summary`, `storage` category breakdown, `recent-files`) and paginated/filterable `ActivityLog` timelines excluding secrets.
- **Background Jobs & Malware Integration:** Celery + Redis worker & Beat schedules (`process_uploaded_file`, Pillow image dimension & PNG thumbnail generation, expired share cleanup, stale upload cleanup, storage reconciliation), plus ClamAV `clamd` TCP `INSTREAM` / `clamscan` CLI scanning and automatic quarantine blocking (`scan_status = "unavailable"` honestly reported when ClamAV is absent).

---

## Documentation Index

- **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Database Design & Alembic Migrations:** [docs/DATABASE.md](docs/DATABASE.md)
- **API Reference:** [docs/API.md](docs/API.md)
- **Security Posture & Hardening:** [SECURITY.md](SECURITY.md) & [docs/SECURITY.md](docs/SECURITY.md)
- **Setup, Env Vars & Troubleshooting:** [docs/SETUP.md](docs/SETUP.md)
- **Testing & Automated Suites:** [docs/TESTING.md](docs/TESTING.md)
- **AWS Migration Readiness (Module 11):** [AWS Architecture](docs/AWS_ARCHITECTURE.md) · [Deployment Plan](docs/AWS_DEPLOYMENT_PLAN.md) · [Cost Considerations](docs/AWS_COST_CONSIDERATIONS.md) · [AWS Security Checklist](docs/AWS_SECURITY_CHECKLIST.md)

---

## Project Structure

```text
cloudvault/
├── backend/                  # FastAPI API, SQLAlchemy models, Alembic 0001–0006, Celery workers, pytest suites
├── frontend/                 # React + TypeScript + Vite web app, AuthContext, protected views, Vitest suites
├── infrastructure/           # Docker Compose (Postgres, MinIO, Redis, Celery Worker/Beat, optional ClamAV) & MinIO policy/init scripts
├── docs/                     # ARCHITECTURE.md, DATABASE.md, API.md, SETUP.md, TESTING.md, SECURITY.md
├── SECURITY.md               # Security controls, threat considerations, known limitations & production checklist
├── .env.example              # Local environment variable template (never commit real .env)
└── README.md
```

---

## Quick Start (Local Development)

> Detailed environment variables, troubleshooting, and optional ClamAV setup are documented in [docs/SETUP.md](docs/SETUP.md).

### 1. Create Environment File
```powershell
Copy-Item .env.example .env
```
*(Update passwords and secrets inside `.env` before starting containers; never commit `.env`.)*

### 2. Start Local Infrastructure & Workers (Docker Compose)
```powershell
docker compose --env-file .env -f infrastructure/docker-compose.yml up -d
docker compose --env-file .env -f infrastructure/docker-compose.yml ps
```

### 3. Apply Database Migrations & Run Backend API
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 4. Run Local Celery Worker (When running outside Docker)
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
celery -A app.workers.celery_app:celery_app worker --loglevel=info --pool=solo
```

### 5. Run Frontend Web App
```powershell
cd frontend
npm install
npm run dev
```

### 6. Run Automated Test Suites
```powershell
# Backend (from backend/)
.\.venv\Scripts\python.exe -m pytest -v

# Frontend (from frontend/)
npm test
npm run typecheck
npm run build
```

---

## Local URLs

- **Frontend Web App:** `http://localhost:5173`
- **Backend Health Check:** `http://localhost:8000/api/v1/health`
- **Backend Swagger Docs (`development` mode):** `http://localhost:8000/docs`
- **MinIO Console:** `http://localhost:9001`
- **MinIO S3 API (`cloudvault-private`):** `http://localhost:9000`
