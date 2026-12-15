# CloudVault — Final Project Status

**Product:** CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System  
**Owner / Developer:** Sujan S (VSB College of Engineering and Technical Campus, Coimbatore)  
**Assessment Date:** 2026-12-14  
**Scope:** Local-First Hardening, Full-Stack Verification, and Production Readiness

---

## Feature-to-Code Traceability & Verification Matrix

| Feature Area | Frontend Implementation | API / Service Implementation | Database / Storage | Verification Status |
|---|---|---|---|---|
| **Authentication & Sessions** | `LoginPage.tsx`, `RegisterPage.tsx`, `AuthContext.tsx` (in-memory JWT, silent refresh) | `api/v1/auth.py`, `services/auth_service.py`, `core/security.py` (Argon2id, HS256 JWT, rotating refresh cookies, CSRF) | `users`, `refresh_sessions`, `storage_quotas` (Alembic `0001`) | **PASS** (Backend pytest + live PostgreSQL HTTP smoke) |
| **Zero-Trust Authorization** | `ProtectedRoute.tsx`, `SecurityPage.tsx` | `api/deps.py`, `api/v1/permissions.py`, `services/permission_service.py` (deny-by-default, `404` IDOR concealment) | `resource_permissions` (Alembic `0004`) | **PASS** (Backend pytest + live cross-user IDOR check) |
| **S3-Compatible Private Storage** | `FileUploadPanel.tsx`, `fileService.ts` | `adapters/storage.py` (`MinIOStorageAdapter`, `AWSS3StorageAdapter`), `api/v1/files.py` | Private SILO bucket `cloudvault-private` (`anonymous=none`), `files` table | **PASS** (Live SILO presigned PUT/GET + `403` anonymous GET verified) |
| **File Management** | `FilesPage.tsx`, `FileModals.tsx`, `TopNav.tsx` global search | `services/file_service.py`, `core/file_validation.py` (magic bytes, MIME/ext allowlist, SHA-256) | `files` (Alembic `0002`, `0003`, `0006`), SILO objects | **PASS** (Backend pytest, Vitest, live HTTP smoke) |
| **Folder Hierarchy** | `FoldersPage.tsx` (breadcrumbs, create/rename/move/delete) | `api/v1/folders.py`, `services/folder_service.py` (cycle guard, empty-delete guard) | `folders` (Alembic `0003`) | **PASS** (Backend pytest, Vitest, live PostgreSQL check) |
| **Expiring & Revocable Sharing** | `SharingPage.tsx`, `CreateShareDialog.tsx`, `PublicSharePage.tsx` | `api/v1/shares.py`, `services/share_service.py` (SHA-256 token hash, expiry, recipient restriction, immediate revocation) | `shares` (Alembic `0005`) | **PASS** (Backend pytest, Vitest, live HTTP smoke + `410` after revoke) |
| **Dashboard & Audit Logs** | `DashboardPage.tsx`, `ActivityPage.tsx` | `api/v1/dashboard.py`, `services/dashboard_service.py`, `services/security_log_service.py` | `activity_logs`, live SQL aggregations | **PASS** (Backend pytest, Vitest, live PostgreSQL queries) |
| **Background Jobs & Beat** | `FilesPage.tsx` worker banner & auto-polling, retry button | `workers/celery_app.py`, `workers/tasks.py`, `services/processing_service.py`, `api/v1/jobs.py` | Redis 7 broker/backend + Celery worker & Beat containers | **PASS** (Live Dockerized `celery-worker` + `celery-beat` verified) |
| **Malware Scanning (ClamAV)** | `FileStatusBadges.tsx` (`unavailable` / `infected` / `clean`) | `services/malware_service.py` (`clamd` TCP `INSTREAM` + `clamscan` CLI) | `files.scan_status`, `quarantined` gate | **PARTIAL** (TCP `INSTREAM` & quarantine verified via ephemeral mock server; real ClamAV container optional & disabled by default) |
| **AWS Migration Adapters** | N/A | `adapters/identity.py` (`CognitoIdentityAdapter`), `adapters/queue.py` (`SQSTaskDispatcher`), `lambda_handler.py`, `infrastructure/aws/` | AWS SAM, HTTP API, least-privilege IAM policies | **PARTIAL** (Offline unit tests & wiring verified; **AWS excluded per ₹0 / Zero-AWS directive**) |
| **Live Chrome Browser E2E** | Complete React SPA (`frontend/dist` built cleanly) | Running locally on `localhost:5173` / `localhost:8000` | PostgreSQL + SILO + Redis + Celery | **NOT VERIFIED** (Chrome remote debugging not enabled on host; API + Vitest + live HTTP smoke verified instead) |
| **Public Cloud Deployment (₹0 Free Tier)** | `frontend/public/_headers`, `frontend/Dockerfile` | `render.yaml`, `backend/scripts/start-render.sh`, `.env.zero-cost.example` | Neon PostgreSQL + Backblaze B2 Private Bucket + Upstash Redis | **BLOCKED BY APPROVAL / CREDENTIALS** (Zero-cost architecture prepared; requires user free-tier account creation/sign-in & repo connection) |

---

## Key Defects Resolved During Hardening

1. **Test Suite Broker Isolation:** Added `backend/tests/conftest.py` and `pytest.ini` `live_infra` marker so SQLite unit tests no longer publish fake task IDs onto the live local Redis broker (which previously caused 12/70 backend tests to fail with `409 Conflict`).
2. **AWS Adapter Runtime Wiring:** Wired `TASK_DISPATCH_BACKEND=sqs` (`get_task_dispatcher`) into `enqueue_file_processing` (`backend/app/workers/tasks.py`) and `IDENTITY_PROVIDER=cognito` (`get_identity_adapter`) into `backend/app/api/deps.py`.
3. **Celery Pool & Result Backend Reset:** Fixed `celery_app` singleton reconfiguration in `jobs.py`, `tasks.py`, and `conftest.py` (`_pool`, `amqp`, `control`, `_backend_cache`).
4. **Frontend Build & Test Fixes:** Fixed 6 TypeScript `tsc -b` errors (`tsconfig.app.json`, `tsconfig.node.json`, `vite.config.ts`, `DashboardPage.tsx`, `BackgroundProcessing.test.tsx`, `SharingFlow.test.tsx`) and 2 Vitest selector collisions (`AppRouter.test.tsx`, `FileManagerAndFolders.test.tsx`).
5. **Real DB Health & Global Search UX:** Replaced hardcoded DB `"connected"` fallback in `DashboardPage.tsx` with live `/api/v1/health/db` polling in `useHealthStatus.ts`; replaced placeholder global search box in `TopNav.tsx` with functional `/app/files?search=...` navigation and auto-refresh for active background jobs.
6. **Production Containerization:** Hardened `backend/Dockerfile` (non-root user, `HEALTHCHECK`, proxy headers), added `frontend/Dockerfile` + `nginx.conf`, created `infrastructure/docker-compose.prod.yml` (private network, no exposed DB/Redis ports, read-only containers, resource limits), `.env.production.example`, and `infrastructure/scripts/backup-postgres.sh`.
