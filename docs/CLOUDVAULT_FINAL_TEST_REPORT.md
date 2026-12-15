# CloudVault — Final Test Report

**Date:** 2026-12-15  
**Target Live Environment:** `https://cloudvault-734.pages.dev` -> `https://cloudvault-api-nvh6.onrender.com` (`dep-dcgfu3afngtc73e7t410`)

---

## 1. Automated Codebase Test Suites

| Suite | Command | Result | Notes |
|---|---|---|---|
| **Backend Pytest** | `.\.venv\Scripts\python.exe -m pytest -v` | **PASS** (`73 passed, 0 failed, 2 skipped`) | 2 opt-in local Docker infra tests (`test_live_minio_bucket_upload_and_private_access`, `test_real_postgres_silo_redis_and_celery_worker_e2e`) skipped cleanly while local Docker Desktop was stopped (both passed earlier during live local container verification). |
| **Frontend Vitest** | `npx vitest run --no-file-parallelism` | **PASS** (`15 passed, 0 failed` across 6 files) | Initial parallel run hit transient Node heap OOM under concurrent processes; sequential run passed 15/15 cleanly. |
| **Frontend TypeScript** | `npm run typecheck` (`tsc --noEmit`) | **PASS** | 0 type errors. |
| **Frontend Prod Bundle** | `vite build` + bundle scan | **PASS** | `VITE_API_BASE_URL=https://cloudvault-api-nvh6.onrender.com/api/v1` embedded; zero `localhost:8000` API fallback or secrets in `dist/assets/*`. |

---

## 2. Live Production End-to-End, Celery & Security Verification (`dep-dcgfu3afngtc73e7t410`)

Executed with temporary QA accounts (`qa1-live-42ba4164@example.com`, `qa2-live-42ba4164@example.com`) and a dynamically generated 16×16 PNG (`91` bytes, SHA-256 `6ff1311b07c01c79886798535708dfebd58f7a05fba48345b414c2cef5a47c86`), using `Origin: https://cloudvault-734.pages.dev`:

| # | Test Case | Status | Evidence & Observed Output |
|---|---|---|---|
| 1 | Frontend public availability & SPA routing | **PASS** | `https://cloudvault-734.pages.dev/` (`HTTP 200`), `/login` & `/app` serve SPA HTML cleanly, security headers present. |
| 2 | Backend & Neon PostgreSQL 18 health | **PASS** | `/api/v1/health` -> `200` (`healthy`), `/api/v1/health/db` -> `200` (`database: "connected"`), `/docs` -> `404`. |
| 3 | User registration & cookie security | **PASS** | `POST /auth/register` -> `201` (`user_id: a2973dfc-0a9e-4341-a3b5-5cbcf7fb72a0`), `HttpOnly; Secure; SameSite=None` refresh cookie + CSRF cookie verified. |
| 4 | Session check & refresh token rotation | **PASS** | `GET /auth/me` -> `200`; `POST /auth/refresh` with `X-CSRF-Token` -> `200` rotated access/refresh tokens. |
| 5 | Worker online status (`/api/v1/jobs/worker-status`) | **PASS** | `celery_broker_configured: true`, `celery_worker_online: true`, `celery_workers: ["celery@srv-dcge1blbedkc73b3koa0-hibernate-6b5c4fd674-894l7"]`. |
| 6 | Nested folder hierarchy creation | **PASS** | Root folder `5654e309-5884-4dfe-9a61-fe03c11f446e` + child folder `71511956-38ac-4237-9b4c-58a8c4a60c85` -> `201`. |
| 7 | Backblaze B2 CORS preflight & presigned upload | **PASS** | `POST /files/upload-url` -> `200` (`file_id: 55ebc402-b04c-49c0-8d3e-777494ab5403`), `OPTIONS` preflight returned `Access-Control-Allow-Origin: https://cloudvault-734.pages.dev`, direct B2 `PUT` succeeded. |
| 8 | Private bucket anonymous denial | **PASS** | Direct anonymous `GET` to Backblaze object URL returned `HTTP 401`. |
| 9 | Real asynchronous Celery processing + Upstash TLS | **PASS** | `POST /files/complete` (`2026-12-15T08:55:20.933Z`) queued task `84ed0dd4-fff0-4208-87ad-66bbead1f01d` (`processing_status: "queued"`, `scan_status: "pending"`). Worker received task (`08:55:22.295Z`) and completed in `5.93s` (`08:55:28.228Z`, `processing_status: "completed"`, `processed_at: 2026-12-15T08:55:28.215Z`). |
| 10 | Database metadata, SHA-256 checksum & PNG thumbnail | **PASS** | `GET /files/55ebc402-...` returned `sha256_checksum: 6ff1311b...` (matches uploaded SHA-256), `image_width: 16`, `image_height: 16`, `thumbnail_available: true`, `storage_exists: true`; `GET /files/55ebc402-.../thumbnail` streamed `83`-byte valid PNG (`200`). |
| 11 | Rename, move & search | **PASS** | `PATCH /files/55ebc402-...` renamed to `qa-renamed-42ba4164.png` and moved to child folder (`200`); `GET /files?search=qa-renamed-42ba4164` returned `total: 1`. |
| 12 | Authorized download & SHA-256 verification | **PASS** | `GET /files/55ebc402-.../download-url` downloaded via presigned GET URL; SHA-256 matched `6ff1311b...`. |
| 13 | Share creation, anonymous access & immediate revocation | **PASS** | `POST /shares` (`share_id: 19a9bda4-4495-45bd-aca2-c0484b821614`) -> anonymous `GET /public/shares/{token}` & `/download` (`200`, matching SHA-256) -> `DELETE /shares/{id}` (`200`) -> subsequent anonymous `/download` denied with `HTTP 410`. |
| 14 | Cross-user IDOR denial (`qa2-live-42ba4164@example.com`) | **PASS** | `GET /files/{id}`, `/download-url`, `/thumbnail`, and `POST /shares` by second account all returned `404 / 404 / 404 / 404`. |
| 15 | Activity audit logs | **PASS** | `GET /files/activities` returned `16` audit entries (`200`). |
| 16 | Logout token invalidation | **PASS** | `POST /auth/logout` (`200`) -> subsequent `POST /auth/refresh` rejected with `HTTP 401`. |
| 17 | Malware scanning check (`CLAMAV_ENABLED=false`) | **PARTIAL (Expected)** | Reported honestly as `scan_status: "unavailable"`, `clamav_mode: "none"`; ClamAV daemon is disabled on 512 MB free tier. |
| 18 | Post-test exact cleanup verification | **PASS** | Deleted file `55ebc402-...` & folders `71511956-...` / `5654e309-...` via API (`GET /files/55ebc402-...` = `404`, direct B2 object & thumbnail = `401`), and deleted only the 2 QA user UUIDs from Neon (`users_cnt=0, files_cnt=0, folders_cnt=0, shares_cnt=0, activities_cnt=0`). |
| 19 | Interactive Chrome UI E2E | **NOT VERIFIED** | Not run to preserve isolation of the owner's regular Chrome profile (`DevToolsActivePort` disabled). |
