# CloudVault — Testing Guide & Suite Summary (`TESTING.md`)

**Release Version:** 1.0.0 (Modules 1–10)

---

## 1. Automated Test Commands

### Backend Unit, Integration, API, Job, Security & E2E Tests
Run from `backend/` using the configured virtual environment:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

Targeted suite runs:
```powershell
# Authentication, sessions, rotation, PostgreSQL migrations
.\.venv\Scripts\python.exe -m pytest tests/test_auth.py -v

# MinIO S3v4 contract, presigned upload, magic bytes, quotas
.\.venv\Scripts\python.exe -m pytest tests/test_files_upload.py -v

# File manager pagination, search, nested folders, cycle prevention
.\.venv\Scripts\python.exe -m pytest tests/test_file_manager_and_folders.py -v

# Zero-trust RBAC, explicit permissions, IDOR defense
.\.venv\Scripts\python.exe -m pytest tests/test_zero_trust_security.py -v

# Expiring & revocable share links, recipient gating, proxy streaming
.\.venv\Scripts\python.exe -m pytest tests/test_shares.py -v

# Dashboard analytics, audit log filtering, secret non-leakage
.\.venv\Scripts\python.exe -m pytest tests/test_dashboard_and_audit.py -v

# Celery async tasks, thumbnails, retries, idempotency, ClamAV quarantine
.\.venv\Scripts\python.exe -m pytest tests/test_background_jobs.py -v

# Security hardening (headers, CORS, 413 payload limits, lockout, rate limits)
.\.venv\Scripts\python.exe -m pytest tests/test_security_hardening.py -v

# Complete 20-step E2E user journey + cross-user denial + restart persistence
.\.venv\Scripts\python.exe -m pytest tests/test_e2e_user_journey.py -v
```

### Live MinIO Integration Check (Optional with Docker Running)
When Docker Compose (`minio`, `postgres`, `redis`) is active:
```powershell
$env:RUN_LIVE_MINIO_TESTS = "true"
.\.venv\Scripts\python.exe -m pytest tests/test_files_upload.py -k live_minio -v
```

### Frontend Component & Integration Tests (Requires Node.js 20+ & `npm install`)
```powershell
cd frontend
npm test
npm run typecheck
npm run build
```

---

## 2. Test Coverage Matrix

| Suite | Scope Covered |
|---|---|
| `backend/tests/test_health.py` | API health, Swagger/OpenAPI schema, CORS preflight, error envelopes, config validators |
| `backend/tests/test_auth.py` | Alembic migrations (`0001`–`0006`), Argon2id hashing, email/password validation, JWT issuance, refresh rotation & reuse revocation, CSRF verification |
| `backend/tests/test_files_upload.py` | S3v4 presigned PUT URLs, extension/MIME/magic-byte inspection, quota enforcement, aborted upload cleanup |
| `backend/tests/test_file_manager_and_folders.py` | Pagination, search/sort/filter, rename/move, nested folders, breadcrumb chains, circular hierarchy rejection, non-empty folder protection |
| `backend/tests/test_zero_trust_security.py` | Deny-by-default authorization, least-privilege explicit grants, revocation, tampered JWT/UUIDs, repeated-failure security alerts |
| `backend/tests/test_shares.py` | CSPRNG share token SHA-256 hashing, expiry, immediate revocation, proxy streaming downloads, recipient email restrictions |
| `backend/tests/test_dashboard_and_audit.py` | Dashboard summary/storage/recent-files SQL aggregation, audit log filters & secret scrubbing, atomic duplicate upload/delete quota safety |
| `backend/tests/test_background_jobs.py` | Eager Celery inspection, Pillow thumbnails, `clamd` TCP `INSTREAM` quarantine, pending-scan blocks, exponential backoff retries, idempotency, worker-offline graceful degradation |
| `backend/tests/test_security_hardening.py` | OWASP security headers, HSTS & disabled docs in prod mode, `413` body limits, `422` password scrubbing, per-account brute-force lockout, public share rate limits, SQLi safety |
| `backend/tests/test_e2e_user_journey.py` | Complete 20-step User A lifecycle -> separate session share access/revocation -> logout -> User B denial/tamper prevention -> restart persistence |
| `frontend/src/test/*.test.tsx` | Router guards, Auth login/register forms, upload/file management modals, sharing UI, dashboard/activity views, background processing retry UI |
