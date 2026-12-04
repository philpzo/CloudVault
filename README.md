# CloudVault

> **CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System**
> *Your Files. Your Control. Your Secure Cloud.*

**Developer:** Sujan S  
**Current Stage:** Module 1 — Foundation and Premium UI (Local-First)

---

## Overview

CloudVault is a full-stack, serverless-ready cloud file storage and sharing platform designed around zero-trust authorization, private object storage, expiring/revocable links, auditability, and storage analytics.

Development follows a **local-first** workflow:
- **Local Object Storage:** MinIO (S3-compatible private bucket; AWS S3 / AWS KMS will be integrated in later modules)
- **Local Relational Database:** PostgreSQL via SQLAlchemy foundation
- **Local Cache / Coordination:** Redis
- **Backend API:** FastAPI (Python)
- **Frontend Web App:** React, TypeScript, Vite, Tailwind CSS

> **Module 1 Scope Notice:** Module 1 establishes the project architecture, design system, all initial UI page shells (Landing, Dashboard, Files, Folders, Sharing, Activity, Security), the FastAPI `/api/v1/health` foundation, and Docker Compose local infrastructure. Authentication, file uploads/downloads, sharing operations, and database business logic are intentionally deferred to later modules.

---

## Project Structure

```text
cloudvault/
├── backend/                 # FastAPI application, configuration, logging, SQLAlchemy base, tests
├── frontend/                # React + TypeScript + Vite + Tailwind CSS UI foundation & tests
├── infrastructure/          # Docker Compose (PostgreSQL, MinIO, Redis) & bucket init scripts
├── docs/                    # Architecture and local setup documentation
├── .env.example             # Environment variable template (never commit .env)
├── .gitignore
└── README.md
```

---

## Quick Start

See [docs/SETUP.md](docs/SETUP.md) for full installation, environment configuration, Docker startup, and test commands, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the Module 1 architectural design.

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
