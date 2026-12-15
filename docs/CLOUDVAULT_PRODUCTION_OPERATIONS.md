# CloudVault — Production Operations Guide

**Scope:** Live ₹0 free-tier deployment (`Cloudflare Pages` + `Render Free` + `Neon PostgreSQL 18` + `Upstash Free Redis` + `Backblaze B2 Private Bucket`).

---

## 1. Service Inventory & Responsibilities

- **Frontend (`cloudvault` on Cloudflare Pages):** `https://cloudvault-734.pages.dev`
  - Built with `VITE_API_BASE_URL=https://cloudvault-api-nvh6.onrender.com/api/v1` from `frontend/` (`npm run build`, output `dist`, security headers in [`frontend/public/_headers`](../frontend/public/_headers)).
- **Backend + Embedded Celery Worker (`cloudvault-api` on Render Free Singapore):** `https://cloudvault-api-nvh6.onrender.com`
  - Service ID: `srv-dcge1blbedkc73b3koa0`, Docker runtime (`backend/Dockerfile`), entrypoint `/app/scripts/start-render.sh`.
  - Runs `alembic upgrade head`, embedded Celery worker (`--concurrency=1 --without-gossip --without-mingle --without-heartbeat --max-tasks-per-child=50`) when `RUN_EMBEDDED_CELERY_WORKER=true` and `REDIS_URL`/`CELERY_BROKER_URL` is configured, and `uvicorn` on dynamic `$PORT`.
- **Database (Neon `CLOUD VAULT`, `aws-ap-southeast-1`):** Project `autumn-cake-93144223`, branch `production` (`br-lively-queen-bivhoscp`), database `neondb`. `app/database/session.py` automatically normalizes `postgresql://` -> `postgresql+psycopg://` with `pool_pre_ping=True` and `pool_recycle=300`.
- **Redis Broker / Result Backend (Upstash `CLOUDVAULT`, `ap-south-1`):** `f98a39da-75f5-41f2-b637-e39ad82758c4` (`rediss://` TLS enforced automatically via `ssl_cert_reqs=ssl.CERT_REQUIRED` in [`celery_app.py`](../backend/app/workers/celery_app.py)).
- **Object Storage (Backblaze B2 `us-east-005`):** Bucket `cloudvault-private-storage` (`allPrivate`, `SSE-B2 AES256`, CORS origin `https://cloudvault-734.pages.dev`), accessed via restricted key `cloudvault-runtime-prod`.

---

## 2. Health Checks & Monitoring

| Endpoint / Check | Purpose | Expected Response |
|---|---|---|
| `GET https://cloudvault-api-nvh6.onrender.com/api/v1/health` | Render liveness probe | `200 OK` `{"status":"healthy","application":"CloudVault"}` |
| `GET https://cloudvault-api-nvh6.onrender.com/api/v1/health/db` | Neon PostgreSQL connectivity | `200 OK` `{"status":"healthy","database":"connected"}` |
| `GET https://cloudvault-api-nvh6.onrender.com/api/v1/jobs/worker-status` *(authenticated)* | Celery worker & ClamAV status | `celery_broker_configured: true`, `celery_worker_online: true` |
| Upstash Console / MCP (`redis_get_stats`) | Monitor monthly command quota | Free tier cap: `500,000` commands/month |
| Render Dashboard Logs | Inspect structured JSON API & Celery logs | Never log env secrets; `request_id` correlates errors |

---

## 3. Common Free-Tier Operational Scenarios

1. **Cold Start After 15 Minutes Idle:**
   - First HTTP request after Render Free sleep takes ~30–50s to boot Uvicorn + embedded Celery worker; subsequent requests respond normally and queued Redis jobs process automatically upon wake-up.
2. **Storage & Expired Share Maintenance:**
   - Celery Beat is intentionally omitted on the ₹0 embedded mode to protect Upstash's 500k monthly command limit. Users/admins can run maintenance safely at any time via authenticated `POST /api/v1/jobs/maintenance/run`.
3. **Redeploying Frontend or Backend:**
   - Backend auto-deploys from `origin/main` (`rootDir: backend`) on Render, or manually via `render deploys create srv-dcge1blbedkc73b3koa0 --wait`.
   - Frontend deploys via `VITE_API_BASE_URL=https://cloudvault-api-nvh6.onrender.com/api/v1 npm run build` inside `frontend/` followed by `npx wrangler pages deploy dist --project-name=cloudvault --branch=main`.
4. **Rollback:**
   - Render supports one-click rollback to any prior healthy deploy (`dep-*`) in Dashboard; Cloudflare Pages supports instant rollback to prior deployment hashes (`https://<hash>.cloudvault-734.pages.dev`) under **Deployments -> Rollback**.
5. **Credential Hygiene:**
   - Keep `.env` and `.env.deploy.local` local-only and gitignored (`.gitignore`). Rotate `JWT_SECRET_KEY`, Backblaze `cloudvault-runtime-prod`, or Upstash password immediately in provider dashboards + Render Environment if ever exposed.
