# CloudVault — Final Test Report (`docs/FINAL_TEST_REPORT.md`)

**Execution Date:** 2026-12-14 / 2026-12-15  
**Scope:** Backend unit/API/security/AWS tests, live local infrastructure integration tests, frontend Vitest + TypeScript + Vite build checks, and live HTTP E2E smoke test.

---

## 1. Test Summary Table

| Suite | Command | Passed | Failed | Skipped | Notes |
|---|---|---:|---:|---:|---|
| **Backend (Isolated Default Run — Final Post-Edit)** | `cd backend && .\.venv\Scripts\python.exe -m pytest -v` | **71** | **0** | **2** | 2 live-Docker tests skipped by default (`MINIO_LIVE_TEST=1` & `CLOUDVAULT_RUN_LIVE_INFRA_TESTS=1` opt-in). |
| **Backend (Full Run Including Live Docker Services — Final Post-Edit)** | `$env:CLOUDVAULT_RUN_LIVE_INFRA_TESTS="1"; $env:MINIO_LIVE_TEST="1"; .\.venv\Scripts\python.exe -m pytest -v` | **74** | **0** | **0** | Verified against live PostgreSQL 16, SILO S3 (`localhost:19000`), Redis 7 (`localhost:16379`), and Dockerized Celery worker (`cloudvault-celery-worker`). |
| **Live HTTP E2E Smoke (Running Uvicorn + Live Stack)** | `live_http_smoke.py` against `http://127.0.0.1:8000` | **1** | **0** | **0** | Verified register, refresh+CSRF, folder create, presigned SILO PUT, complete, live Celery worker SHA-256 processing, download checksum match, rename, share, anonymous download, immediate revoke (`410`), logout, and cleanup. |
| **Frontend Vitest (Final Post-Edit)** | `cd frontend && npm test -- --run` | **15** (6 files) | **0** | **0** | Covers `AppRouter`, `FilesUpload`, `FileManagerAndFolders`, `SharingFlow`, `DashboardAndActivity`, `BackgroundProcessing`. |
| **Frontend TypeScript Check (`tsc --noEmit`)** | `cd frontend && npm run typecheck` | **PASS** | **0** | — | Zero type errors. |
| **Frontend Production Build (`tsc -b && vite build`)** | `cd frontend && npm run build` | **PASS** | **0** | — | Built `dist/` (`index.html` + CSS + JS bundle); secret scan found 0 leaked backend secrets. |
| **Frontend Dependency Audit (`npm audit --omit=dev`)** | `cd frontend && npm audit --omit=dev` | **PASS** | **0** | — | `0` runtime vulnerabilities (`3` dev-only advisories in `vitest`/`tinypool`). |
| **Live Chrome Browser UI E2E** | `browser` subagent at `http://localhost:5173` | **0** | **0** | **1 (Blocked)** | **NOT VERIFIED:** Chrome remote debugging (`DevToolsActivePort`) was not enabled on host Chrome instance. |

---

## 2. Backend Test Coverage Breakdown (74 Collected Items)

- `tests/test_auth.py` (**18 tests**): Alembic schema/indexes, DB health, Argon2id registration, duplicate/invalid email & weak password validation, login/wrong-password rejection, JWT expiration enforcement, refresh rotation + CSRF + reuse detection, logout revocation, user isolation.
- `tests/test_aws_readiness.py` (**7 tests**): Local defaults preservation, `AWSS3StorageAdapter` SSE-KMS & PAB enforcement, `CognitoIdentityAdapter` RS256 JWKS verification, `SQSTaskDispatcher` & `lambda_handler` (`api_handler` / `sqs_worker_handler`), IAM least-privilege & SAM template validation, `enqueue_file_processing` SQS routing, `deps.py` Cognito identity routing.
- `tests/test_background_jobs.py` (**5 tests**): Eager thumbnail/checksum & honest `unavailable` ClamAV status, `clamd` TCP `INSTREAM` quarantine blocking downloads/shares, pending-scan `409` gate, retry exponential backoff & idempotency & worker-offline fallback, periodic cleanup & reconciliation.
- `tests/test_dashboard_and_audit.py` (**4 tests**): Dashboard summary/storage analytics, strict user isolation, audit filtering & zero secret leakage, quota double-count prevention.
- `tests/test_e2e_user_journey.py` (**1 comprehensive 20-step test**): Full lifecycle plus simulated restart persistence.
- `tests/test_file_manager_and_folders.py` (**5 tests**): Pagination/search/filter/sorting, detail/download/rename/delete, storage delete consistency & reconciliation, nested folders/breadcrumbs/cycle prevention/safe delete, two-account isolation.
- `tests/test_files_upload.py` (**13 tests, 1 live SILO opt-in**): Presigned `s3v4` URLs, upload lifecycle, invalid extension/MIME/traversal rejection, spoofed magic-byte rejection & deletion, oversized payload rejection, cross-user isolation, abort cleanup, quota enforcement, live SILO upload + `403` anonymous GET check.
- `tests/test_health.py` (**5 tests**): `/health`, `/docs`, `/openapi.json`, CORS preflight, structured `404` envelope, comma-separated CORS parsing.
- `tests/test_live_infrastructure.py` (**1 live-infra test**): End-to-end verification against real PostgreSQL 16, SILO S3 (`localhost:19000`), Redis 7 (`localhost:16379`), and Dockerized `cloudvault-celery-worker` (`process_uploaded_file`, PNG thumbnail generation, SHA-256 verification, share download, revocation, IDOR check, and `cleanup_expired_shares` via Redis).
- `tests/test_security_hardening.py` (**6 tests**): OWASP headers, strict CORS, `413` body size limit, `422` password scrubbing, production `/docs` disable + HSTS, JWT tampering / `alg: none` / brute-force lockout, public share & API rate limits, IDOR/SQLi/XSS-in-txt/thumbnail gates, `COOKIE_SAMESITE=none` + `rediss://` TLS checks.
- `tests/test_shares.py` (**5 tests**): Token SHA-256 hashing, multiple streaming downloads, invalid/expired rejection (`404`/`410`), immediate revocation, deleted file share block, recipient email restriction.
- `tests/test_zero_trust_security.py` (**4 tests**): Two-user zero-trust isolation, explicit grant least-privilege & revocation, invalid/expired tokens, presigned TTL limits.

---

## 3. Baseline vs. Final Improvement

- **Initial State Observed:**
  - Backend `pytest`: **12 failed, 57 passed, 1 skipped** (due to test suite leaking tasks onto live Redis).
  - Frontend `vitest`: **2 failed, 11 passed** (`AppRouter.test.tsx`, `FileManagerAndFolders.test.tsx`).
  - Frontend `tsc -b && vite build`: **Failed** with **6 TypeScript errors**.
- **Final State Observed:**
  - Backend `pytest` (isolated default): **71 passed, 0 failed, 2 opt-in skipped**.
  - Backend `pytest` (with live Docker services): **73 passed, 0 failed, 0 skipped**.
  - Frontend `vitest`: **15 passed, 0 failed**.
  - Frontend `tsc --noEmit` & `tsc -b && vite build`: **PASS (0 errors)**.
