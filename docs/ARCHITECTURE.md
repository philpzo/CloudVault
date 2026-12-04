# CloudVault — Architecture (v1.0.0)

**Project Title:** CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System  
**Tagline:** *Your Files. Your Control. Your Secure Cloud.*  
**Current Release:** v1.0.0 (Modules 1–10 — Local-First Complete)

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
5. **Audit Trail & Concurrency-Safe Quota Accounting (Module 7):**
   - `auth_service`, `file_service`, `folder_service`, `share_service`, and `permission_service` record structured `ActivityLog` entries (`category`, `action`, `outcome`, sanitized `detail`, optional `file_id`, `ip_address`) while stripping secrets (passwords, JWTs, cookies, raw share tokens).
   - `complete_upload` and `delete_file` execute atomic status transitions (`pending -> active`, `active -> deleted`) and recalculate `StorageQuota.used_storage_bytes` directly from summed active files to prevent double-counting.
6. **Celery Asynchronous Processing & Malware Scanning (Module 8):**
   - `backend/app/workers/celery_app.py` connects Celery 5.7+ to Redis (`CELERY_BROKER_URL` / `CELERY_RESULT_BACKEND`) with late acknowledgments, hard/soft time limits, exponential retry backoff, idempotent database guards, and scheduled Beat maintenance (`cleanup_incomplete_uploads`, `cleanup_expired_shares`, `reconcile_all_storage`).
   - `backend/app/services/malware_service.py` integrates real ClamAV scanning via TCP `clamd` (`INSTREAM`) or local `clamscan` CLI, quarantines infected files (`status = "quarantined"`, `scan_status = "infected"`), and refuses to report files clean when ClamAV is missing (`scan_status = "unavailable"`).

---

## 2. System Topology (Local-First)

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

## 3. Backend Architecture (`backend/app/`)

| Layer | Purpose |
|---|---|
| `core/config.py` & `core/security.py` | `pydantic-settings` config, Argon2id hashing, HS256 JWTs, CSRF tokens, rate limiting & account lockout |
| `core/file_validation.py` & `core/permissions.py` | Filename sanitization, MIME allowlists, magic-byte inspection, zero-trust `PermissionAction` enum |
| `core/exceptions.py` & `core/logging.py` | Scrubbed JSON error envelopes (`input` redacted on `422`) and structured logs with `X-Request-ID` |
| `database/session.py` & `models/` | SQLAlchemy 2.0 `DeclarativeBase`, session factory, `User`, `RefreshSession`, `StorageQuota`, `Folder`, `FileRecord`, `ResourcePermission`, `Share`, `ActivityLog` |
| `adapters/storage.py` | Modular `StorageAdapter` contract and S3v4 `MinIOStorageAdapter` |
| `api/v1/` & `services/` | Versioned FastAPI endpoints (`health`, `auth`, `files`, `folders`, `permissions`, `shares`, `public/shares`, `dashboard`, `activity`, `jobs`) |
| `workers/` | Celery 5.7+ Redis app (`celery_app.py`) and idempotent async tasks (`tasks.py`) + Beat schedules |

---

## 4. Frontend Architecture (`frontend/src/`)

| Directory | Purpose |
|---|---|
| `components/ui/` | Design-system primitives (`Button`, `Input`, `Card`, `Badge`, `Dialog`, `EmptyState`, `LoadingState`) |
| `components/layout/` & `layouts/` | Responsive `Sidebar`, `TopNav`, `MarketingLayout`, and protected `AppShellLayout` |
| `components/files/` & `components/sharing/` | Direct presigned MinIO upload panel, file/folder modals, thumbnail preview, retry/scan badges, share creation modal |
| `context/` & `hooks/` | `AuthContext` (in-memory JWT + cookie refresh lifecycle), `useAuth`, `useHealthStatus`, `useSidebar` |
| `pages/` | `LandingPage`, `LoginPage`, `RegisterPage`, `PublicSharePage`, `DashboardPage`, `FilesPage`, `FoldersPage`, `SharingPage`, `ActivityPage`, `SecurityPage`, `NotFoundPage` |
| `services/` & `types/` | Typed `apiClient` (`X-CSRF-Token` + credentials), domain services (`auth`, `file`, `folder`, `share`, `dashboard`), TypeScript API schemas |

---

## 5. Local Infrastructure (`infrastructure/`)

- **PostgreSQL 16 (Alpine):** Primary relational datastore (`cloudvault` DB, persistent named volume `cloudvault_postgres_data`).
- **MinIO:** Local S3-compatible object storage (`9000` S3 API, `9001` Web Console, persistent named volume `cloudvault_minio_data`). Private bucket `cloudvault-private` initialized via `minio-init` helper container or `infrastructure/scripts/init-minio.{sh,ps1}`.
- **Redis 7 (Alpine):** Password-protected cache/rate-limit/session coordination store (persistent named volume `cloudvault_redis_data`).

All containers share an internal bridge network (`cloudvault_network`), use health checks, and apply `restart: unless-stopped`.
