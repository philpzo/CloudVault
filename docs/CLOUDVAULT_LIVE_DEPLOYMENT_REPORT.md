# CloudVault — Live Deployment Report

**Date:** 2026-12-15  
**Product:** CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System  
**Developer & Owner:** Sujan S — VSB College of Engineering and Technical Campus, Coimbatore  
**Overall Readiness Status:** **DEPLOYED WITH LIMITATIONS** *(all core cloud integrations — Cloudflare Pages, Render Free FastAPI + embedded Celery worker, Neon PostgreSQL 18, Upstash Redis TLS, Backblaze B2 private storage — are live and verified end-to-end; interactive Chrome UI E2E was not executed due to host Chrome profile isolation, and optional ClamAV malware scanning is disabled on the 512 MB free tier)*

---

## 1. Live Production Endpoints & Cloud Resources (`₹0 / $0`)

| Component | Provider & Resource | Tier / Budget | Live Status | Evidence / Identifier |
|---|---|---|---|---|
| **Frontend (React 18 SPA)** | Cloudflare Pages (`cloudvault`) | Free (`$0/mo`, no CC) | **PASS** | https://cloudvault-734.pages.dev (`HTTP 200`, `_headers` security headers, native SPA routing, `VITE_API_BASE_URL=https://cloudvault-api-nvh6.onrender.com/api/v1`, zero `localhost:8000` in bundle) |
| **Backend API + Embedded Worker** | Render Web Service (`cloudvault-api`) | Free (`$0/mo`, 512 MB RAM, Singapore) | **PASS** | https://cloudvault-api-nvh6.onrender.com (`srv-dcge1blbedkc73b3koa0`, active deploy `dep-dcgfu3afngtc73e7t410` on commit `d789170cb6dd71c36235e92be9d87ffe9fe443eb`, `dockerCommand: /app/scripts/start-render.sh`) |
| **PostgreSQL 18 Database** | Neon (`CLOUD VAULT`) | Free (`free_v3`, `$0/mo`, `aws-ap-southeast-1`) | **PASS** | Project `autumn-cake-93144223`, branch `production` (`br-lively-queen-bivhoscp`), database `neondb`, Alembic `0001`–`0006` (`9` tables), `/api/v1/health/db` = `connected` |
| **Redis TLS Broker / Backend** | Upstash (`CLOUDVAULT`) | Free (`$0/mo`, 500k cmds/mo, `ap-south-1` primary) | **PASS** | Database `f98a39da-75f5-41f2-b637-e39ad82758c4`, `knowing-jaguar-255047.upstash.io:6379` (`rediss://` TLS, `626` daily commands observed during QA) |
| **Private Object Storage** | Backblaze B2 (`cloudvault-private-storage`) | Free (`$0/mo` up to 10 GB, `us-east-005`) | **PASS** | Bucket `852a84890c5e7588a420041d`, `allPrivate`, `SSE-B2 AES256`, CORS scoped to `https://cloudvault-734.pages.dev`, restricted key `cloudvault-runtime-prod` (`cloudvault-bootstrap` revoked) |
| **Source Control** | GitHub (`PHILPZO/CloudVault`) | Free (`main`) | **PASS** | https://github.com/philpzo/CloudVault (`d789170cb6dd71c36235e92be9d87ffe9fe443eb`) |

---

## 2. Deployment Architecture & Security Verification

- **Cross-Origin Auth & Transport Security:**
  - `APP_ENV=production`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=none`, explicit `CORS_ORIGINS=["https://cloudvault-734.pages.dev"]`, explicit `ALLOWED_HOSTS=["cloudvault-api-nvh6.onrender.com","localhost","127.0.0.1"]`, and `/docs` disabled (`404`).
  - Render enforces HTTPS and emits `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy`.
  - Cloudflare Pages applies [frontend/public/_headers](../frontend/public/_headers) (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`).
- **Storage Privacy & Key Isolation:**
  - Backblaze B2 uses bucket-restricted credentials (`listBuckets`, `listFiles`, `readFiles`, `writeFiles`, `deleteFiles` only on `cloudvault-private-storage`).
  - Anonymous direct HTTP requests to Backblaze object URLs (`users/...` and `thumbnails/...`) return `401`.
  - No database URLs, JWT secrets, Redis passwords, or Backblaze keys exist in Git commits or `frontend/dist/`.
- **Asynchronous Background Processing (`start-render.sh`):**
  - Because Render Free has no free standalone Background Worker service (`$7/mo` min), [`backend/scripts/start-render.sh`](../backend/scripts/start-render.sh) launches `alembic upgrade head`, an embedded single-concurrency Celery worker (`--concurrency=1 --without-gossip --without-mingle --without-heartbeat --max-tasks-per-child=50`) when `REDIS_URL` or `CELERY_BROKER_URL` is configured, and `uvicorn` with graceful signal cleanup (`trap cleanup EXIT INT TERM`).

---

## 3. Budget & Free-Tier Limitations

- **Budget Confirmation:** **₹0 / \$0** spent. Zero AWS resources provisioned, zero credit cards added, and zero paid subscriptions or upgrades activated.
- **Known Limitations:**
  1. **Render Free 15-Minute Idle Sleep:** `cloudvault-api` spins down after 15 minutes without HTTP traffic (~30–50s cold start), pausing the embedded Celery worker until the next HTTP request wakes the instance.
  2. **Celery Beat Omitted in Free Mode:** Periodic Beat scheduling is intentionally disabled in `start-render.sh` to stay well inside Upstash Free's 500,000 commands/month quota; manual/on-demand maintenance remains available via authenticated `POST /api/v1/jobs/maintenance/run`.
  3. **Malware Scanning (`CLAMAV_ENABLED=false`):** ClamAV is disabled on 512 MB free containers; the backend and worker honestly report `scan_status: "unavailable"`.
  4. **In-Memory Rate Limiting:** API/auth rate limiters are single-instance in-memory (`SlidingWindowRateLimiter`).
  5. **Browser UI E2E:** Verified programmatically against live API + Cloudflare SPA bundle; interactive Chrome DevTools session was intentionally not attached to the user's personal Chrome profile (`chrome://inspect/#remote-debugging` kept off).
