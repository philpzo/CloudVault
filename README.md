# CloudVault

> **CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System**
> *Your Files. Your Control. Your Secure Cloud.*

**Developer:** Sujan S  
**Current Stage:** Module 5 — Zero-Trust Authorization and Access Control (Local-First)

---

## Overview

CloudVault is a full-stack, serverless-ready cloud file storage and sharing platform designed around zero-trust authorization, private object storage, expiring/revocable links, auditability, and storage analytics.

Development follows a **local-first** workflow:
- **Local Object Storage:** MinIO (S3-compatible private bucket with separate admin and least-privilege app credentials; AWS S3 / AWS KMS will be integrated in later phases)
- **Local Relational Database:** PostgreSQL via SQLAlchemy 2.0 + Alembic migrations
- **Local Cache / Coordination:** Redis
- **Backend API:** FastAPI (Python) with Argon2id + JWT + HttpOnly refresh-session rotation + deny-by-default zero-trust permission engine
- **Frontend Web App:** React, TypeScript, Vite, Tailwind CSS

> **Module 5 Scope Notice:** Module 5 implements the centralized deny-by-default permission engine (`read`, `upload`, `download`, `rename`, `move`, `delete`, `share`), `resource_permissions` grants/revocation, strict schema `extra="forbid"` IDOR protection, presigned URL TTL upper bounds, security audit logging with repeated-failure detection, and [docs/SECURITY.md](docs/SECURITY.md). Public expiring share links arrive in Module 6.

---

## Project Structure

```text
cloudvault/
├── backend/                 # FastAPI app, SQLAlchemy models, Alembic migrations, auth & tests
├── frontend/                # React + TypeScript + Vite UI, AuthContext, protected routes & tests
├── infrastructure/          # Docker Compose (PostgreSQL, MinIO, Redis) & bucket init scripts
├── docs/                    # Architecture, Setup, Database, and API documentation
├── .env.example             # Environment variable template (never commit .env)
├── .gitignore
└── README.md
```

---

## Quick Start

See [docs/SETUP.md](docs/SETUP.md) for installation and execution commands, [docs/DATABASE.md](docs/DATABASE.md) for schema & Alembic details, [docs/API.md](docs/API.md) for endpoint contracts, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for overall architecture.

### 1. Configure Environment
```powershell
Copy-Item .env.example .env
```
Update local credentials in `.env` as needed.

### 2. Start Local Infrastructure
```powershell
docker compose --env-file .env -f infrastructure/docker-compose.yml up -d
```

### 3. Run Backend (FastAPI)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
- Health check: `http://localhost:8000/api/v1/health`
- Swagger UI: `http://localhost:8000/docs`

### 4. Run Frontend (Vite + React)
```powershell
cd frontend
npm install
npm run dev
```
- Web App: `http://localhost:5173`
