# CloudVault — Architecture (Module 4)

**Project Title:** CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System  
**Tagline:** *Your Files. Your Control. Your Secure Cloud.*  
**Current Module:** 4 — File Manager and Folder Management

---

## 1. Architectural Principles

1. **Local-First Parity:** PostgreSQL, S3-compatible MinIO, and Redis run locally via Docker Compose so development and automated testing stay deterministic before cloud deployment.
2. **Adapter Boundary for Future AWS Integration:** `backend/app/adapters/storage.py` defines `StorageAdapter` and `MinIOStorageAdapter` using `boto3` S3v4 so a future AWS S3 + KMS adapter plugs in without changing services or endpoints.
3. **Zero-Trust Authentication & Token Hygiene:**
   - Passwords are hashed with **Argon2id** (`argon2-cffi`).
   - Short-lived **access JWTs** are kept strictly in browser memory (never `localStorage`).
   - Long-lived **refresh sessions** use CSPRNG opaque tokens stored as **SHA-256 hashes** in PostgreSQL and delivered via `HttpOnly` cookies with `SameSite` and double-submit `X-CSRF-Token` verification.
4. **Private Storage & Two-Phase Verified Uploads:**
   - MinIO bucket `cloudvault-private` enforces `anonymous=none` (no public access) and separates root admin credentials from least-privilege application S3 credentials (`infrastructure/minio/cloudvault-app-policy.json`).
   - Browser uploads go directly to MinIO via short-lived presigned `PUT` URLs (`POST /api/v1/files/upload-url`), followed by mandatory server-side existence, size, quota, and magic-byte signature verification (`POST /api/v1/files/complete`).

---

## 2. System Topology (Module 1)

```text
+---------------------------+          HTTP (CORS)          +--------------------------------+
|  Frontend (React + Vite)  | ----------------------------> |  Backend (FastAPI + Uvicorn)   |
|  http://localhost:5173    |   GET /api/v1/health          |  http://localhost:8000         |
+---------------------------+                               +--------------------------------+
                                                               |            |             |
                                                   (foundation)|            | (reserved)  | (reserved)
                                                               v            v             v
                                                        +------------+ +---------+ +------------+
                                                        | PostgreSQL | |  MinIO  | |   Redis    |
                                                        |   :5432    | | :9000/1 | |   :6379    |
                                                        +------------+ +---------+ +------------+
```

> In Module 1, PostgreSQL, MinIO, and Redis are provisioned and health-checked via Docker Compose, and the backend exposes SQLAlchemy base configuration and settings without business tables or active storage/auth endpoints yet.

---

## 3. Backend Foundation (`backend/app/`)

| Layer | Purpose in Module 1 |
|---|---|
| `core/config.py` | Typed `pydantic-settings` configuration loaded from environment variables / `.env` |
| `core/logging.py` | Structured JSON/key-value logging configuration with request correlation context |
| `core/exceptions.py` | Centralized exception handlers returning consistent JSON error envelopes |
| `database/session.py` | SQLAlchemy `DeclarativeBase` and lazy engine/session factory configuration |
| `api/v1/health.py` | `GET /api/v1/health` endpoint returning `{"status": "healthy", "application": "CloudVault"}` |
| `schemas/health.py` | Pydantic response schema for health checks |
| `models/`, `services/`, `adapters/` | Reserved architectural package boundaries for Module 2+ |

---

## 4. Frontend Foundation (`frontend/src/`)

| Directory | Purpose in Module 1 |
|---|---|
| `components/ui/` | Cohesive design-system primitives (`Button`, `Input`, `Card`, `Badge`, `Dialog`, `EmptyState`, `LoadingState`) |
| `components/layout/` | Responsive `Sidebar`, `TopNav`, and clear `ModulePreviewBanner` |
| `layouts/` | `MarketingLayout` (landing) and `AppShellLayout` (authenticated-style workspace shell) |
| `pages/` | `LandingPage`, `DashboardPage`, `FilesPage`, `FoldersPage`, `SharingPage`, `ActivityPage`, `SecurityPage`, `NotFoundPage` |
| `services/` & `hooks/` | Real `healthService` + `useHealthStatus` polling/checking `/api/v1/health` |
| `data/demoPreview.ts` | Isolated visual preview fixtures (clearly marked in the UI as static Module 1 previews) |

---

## 5. Local Infrastructure (`infrastructure/`)

- **PostgreSQL 16 (Alpine):** Primary relational datastore (`cloudvault` DB, persistent named volume `cloudvault_postgres_data`).
- **MinIO:** Local S3-compatible object storage (`9000` S3 API, `9001` Web Console, persistent named volume `cloudvault_minio_data`). Private bucket `cloudvault-private` initialized via `minio-init` helper container or `infrastructure/scripts/init-minio.{sh,ps1}`.
- **Redis 7 (Alpine):** Password-protected cache/rate-limit/session coordination store (persistent named volume `cloudvault_redis_data`).

All containers share an internal bridge network (`cloudvault_network`), use health checks, and apply `restart: unless-stopped`.
