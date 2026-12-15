# CloudVault

> **CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System**  
> *Authenticate every user. Authorize every action. Trust nothing by default.*

**Developer & Owner:** Sujan S — VSB College of Engineering and Technical Campus, Coimbatore  
**Version:** v1.0.0

---

## Overview

CloudVault is a full-stack cloud file storage and sharing platform built as a modular monolith with deny-by-default zero-trust authorization, private S3-compatible object storage, expiring and immediately revocable share links, live PostgreSQL analytics, tamper-evident audit logging, asynchronous Celery background processing, and AWS serverless migration readiness.

### Key Features
- **Zero-Trust Authentication & Sessions:** Argon2id password hashing, short-lived JWT access tokens (kept in React memory only), SHA-256 hashed rotating `HttpOnly` refresh cookies with reuse detection, double-submit `X-CSRF-Token`, per-IP rate limiting, and per-account brute-force lockout (`429`).
- **Private Object Storage (`S3-Compatible`):** Strictly private `cloudvault-private` bucket (`anonymous=none`), scoped app credentials, S3v4 presigned PUT/GET URLs, filename sanitization, MIME/extension allowlist, magic-byte validation, and SHA-256 checksums.
- **File & Folder Workspace:** Paginated search, global header search, category filters, sorting, grid/list views, nested folders, breadcrumb trails, circular-move prevention, and quota-safe deletes.
- **Zero-Trust Authorization & Controlled Sharing:** Central deny-by-default permission engine (`read`, `upload`, `download`, `rename`, `move`, `delete`, `share`), `404` IDOR concealment, CSPRNG SHA-256 hashed share tokens, expiry enforcement, recipient restrictions, immediate revocation (`410 Gone`), and proxy streaming downloads.
- **Dashboard & Audit Logs:** Real-time PostgreSQL metrics (`summary`, `storage` category breakdown, `recent-files`) and filterable paginated audit timelines.
- **Background Processing & Malware Integration:** Celery + Redis worker and Beat schedules (`process_uploaded_file`, PNG thumbnails, expired share cleanup, stale upload cleanup, storage reconciliation) plus optional ClamAV `clamd` / `clamscan` scanning and quarantine blocking.

---

## Architecture & Technology Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router, Lucide React, Vitest, React Testing Library
- **Backend:** Python 3.12, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.0, Alembic (`0001`–`0006`)
- **Database:** PostgreSQL 16 (AWS RDS/Aurora PostgreSQL for cloud deployment)
- **Object Storage:** SILO / MinIO S3-compatible private bucket locally; Amazon S3 + SSE-KMS for AWS production
- **Background Jobs:** Redis 7 + Celery Worker & Beat locally; Amazon SQS + AWS Lambda adapters (`infrastructure/aws/template.yaml`)

---

## Quick Start (Local Development)

### 1. Environment Configuration
Copy `.env.example` to `.env` and set strong local credentials (never commit `.env`):
```powershell
Copy-Item .env.example .env
```

### 2. Start Local Infrastructure & Workers (Docker Compose)
```powershell
docker compose --env-file .env -f infrastructure/docker-compose.yml up -d
docker compose --env-file .env -f infrastructure/docker-compose.yml ps
```

### 3. Apply Migrations & Run Backend API
```powershell
cd backend
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 4. Run Frontend Web App
```powershell
cd frontend
npm install
npm run dev
```

### 5. Run Automated Tests
```powershell
# Backend unit/API/security suite (isolated from live Redis)
cd backend
.\.venv\Scripts\python.exe -m pytest -v

# Backend full suite including live PostgreSQL + SILO + Redis + Celery worker
$env:CLOUDVAULT_RUN_LIVE_INFRA_TESTS="1"; $env:MINIO_LIVE_TEST="1"; .\.venv\Scripts\python.exe -m pytest -v

# Frontend Vitest, TypeScript check, and production build
cd ..\frontend
npm test -- --run
npm run typecheck
npm run build
```

---

## Deployment & Documentation

- **Production Deployment Guide:** [docs/PRODUCTION_DEPLOYMENT_GUIDE.md](docs/PRODUCTION_DEPLOYMENT_GUIDE.md) (`infrastructure/docker-compose.prod.yml`, `.env.production.example`, `frontend/Dockerfile`, `backend/Dockerfile`)
- **Final Project Status:** [docs/FINAL_PROJECT_STATUS.md](docs/FINAL_PROJECT_STATUS.md)
- **Final Delivery Report:** [docs/CLOUDVAULT_FINAL_DELIVERY_REPORT.md](docs/CLOUDVAULT_FINAL_DELIVERY_REPORT.md)
- **Security Review:** [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) & [SECURITY.md](SECURITY.md)
- **Final Test Report:** [docs/FINAL_TEST_REPORT.md](docs/FINAL_TEST_REPORT.md)
- **Operations Runbook:** [docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md)
- **AWS Migration Blueprints:** [docs/AWS_ARCHITECTURE.md](docs/AWS_ARCHITECTURE.md) · [docs/AWS_DEPLOYMENT_PLAN.md](docs/AWS_DEPLOYMENT_PLAN.md) · [docs/AWS_COST_CONSIDERATIONS.md](docs/AWS_COST_CONSIDERATIONS.md)

---

## Known Limitations

- **ClamAV Optional & Disabled by Default:** `CLAMAV_ENABLED=false` in default local configuration; files honestly report `scan_status="unavailable"` unless ClamAV is enabled (`--profile malware-scan`).
- **In-Memory Rate Limiting:** Sliding-window counters are per-process; multi-replica production requires backing rate limiters with Redis.
- **Commercial Licensing for Local Storage:** Evaluate `pgsty/silo` licensing before any commercial deployment; Amazon S3 is recommended for production.
- **Cloud Hosting:** Production Docker and AWS SAM manifests are prepared, while live cloud provisioning requires owner credentials and billing approval.
