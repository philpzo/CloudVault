# CloudVault — Low-Cost & Free-Tier Deployment Plan

**Objective:** Deploy the full CloudVault stack (React 18, FastAPI, PostgreSQL 16, Redis, Celery processing, and real private S3-compatible object storage) at the lowest possible cost using provider-generated HTTPS subdomains—with **no custom domain required initially** and **no paid resources created without explicit approval**.

---

## 1. Provider Evaluation (Current Free Tiers, Limits & Card Requirements)

| Layer | Provider | Free Tier Allowance | Key Limitations / Catches | Credit Card Required? | Post-Free-Tier Cost |
|---|---|---|---|---|---|
| **Frontend (React SPA)** | **Cloudflare Pages** | Unlimited static bandwidth, 500 builds/mo, `*.pages.dev` HTTPS, commercial use allowed | 20k files / 25 MiB max file size | **No** (for Pages) | `$0` (or `$5/mo` Workers Paid) |
| **Frontend (Alt)** | **Vercel Hobby** | 100 GB bandwidth/mo, `*.vercel.app` HTTPS | **Non-commercial only**; hard pause at 100 GB | **No** | `$20/seat/mo` (Pro) |
| **Backend API & Workers** | **Render** | Free Web Service (`*.onrender.com`, 512 MB RAM, 750 hrs/mo) | Web sleeps after 15m idle (~50s cold start); **NO free Background Workers** | **No** | `$7/mo` Starter Web + `$7/mo` Starter Worker |
| **Backend API & Workers (Alt)** | **Railway** | Trial (`$5` / 30 days) -> Free (`$1–$5/mo` metered credit, 3 services, `512 MB` RAM, `*.up.railway.app`) | Free services sleep after 5–10m inactivity | **No** (Free/Trial); **Yes** (Hobby) | `$5/mo` min (Hobby, always-on) + usage |
| **Backend API (Alt)** | **Koyeb** | 1 Free Web Service (`512 MB` / `0.1 vCPU`) | **NO free Worker Services**; sleeps after 1h; Free Postgres capped at 5 hrs/mo | **Yes** (`$29` pre-auth hold) | Eco `$2.68+/mo` per service |
| **Backend API (Alt)** | **Fly.io** | `$5/mo` personal allowance (with CC) | Without CC, limited to `$1` / 7-day trial | **Yes** (for recurring `$5` allowance) | Usage-based above `$5/mo` |
| **PostgreSQL 16** | **Neon** | 1 GB/project, 100 CU-hours/mo, 5 GB egress, scales to zero | Cold wake latency (~0.5–1s) on idle; 6h restore window | **No** | `$19/mo` (Launch) or usage |
| **PostgreSQL 16 (Alt)** | **Render Free PG** | 256 MB RAM, 1 GB storage | **Auto-deleted after 30 days** (unsuitable beyond short demos) | **No** | `$6/mo`+ |
| **PostgreSQL 16 (Alt)** | **Supabase** | 500 MB DB, 5 GB egress | **Pauses after 7 days** of zero DB requests; no free backups | **No** | `$25/mo` (Pro) |
| **Redis (Broker)** | **Upstash** | 1 free DB, 500k commands/mo, 256 MB, 10 GB bandwidth, `rediss://` TLS | Command cap (`500k/mo` — **Celery Beat polling must be infrequent or disabled on free tier** so idle polling does not exhaust commands!) | **No** | Pay-as-you-go (`$0.2/100k` cmds) |
| **S3-Compatible Storage** | **Backblaze B2** | 10 GB always free, free API calls, free egress up to 3x stored data, S3v4 + CORS | Public buckets require CC; **private buckets work with no CC** | **No** (for private buckets!) | `$6.95/TB/mo` (`~$0.007/GB`) |
| **S3-Compatible Storage (Alt)** | **Cloudflare R2** | 10 GB/mo, 1M Class A + 10M Class B ops, **$0 egress always** | Overages billed automatically if exceeded | **Yes** (required at signup) | `~$0.015–$0.0185/GB-mo` |

---

## 2. Architecture Comparison (Preserving PostgreSQL & Real S3 Object Storage)

### Architecture A — **$0 True Free / Zero-Credit-Card Stack** (Best for Initial Live Link & Evaluation)
- **Frontend:** Cloudflare Pages (`https://<project>.pages.dev`) — `$0`, no CC.
- **Backend API:** Render Free Web Service (`https://<service>.onrender.com`) — `$0`, no CC.
- **Database:** Neon Free PostgreSQL 16 (`postgresql+psycopg://...?sslmode=require`) — `$0`, no CC, persistent (no 30-day deletion).
- **Queue / Cache:** Upstash Free Redis (`rediss://...?ssl_cert_reqs=CERT_REQUIRED` or handled automatically by `celery_app.py`) — `$0`, no CC.
- **Object Storage:** Backblaze B2 Private Bucket (`s3.<region>.backblazeb2.com`, S3v4 + CORS) — `$0` (up to 10 GB), no CC.
- **Background Processing Preservation on `₹0` Tier (`backend/scripts/start-render.sh` + `render.yaml`):**
  - Because Render Free does **not** include a free standalone Background Worker service (`$7/mo` min), `backend/scripts/start-render.sh` supports `RUN_EMBEDDED_CELERY_WORKER=true` alongside Uvicorn (`--concurrency=1 --without-gossip --without-mingle --without-heartbeat --max-tasks-per-child=50`) with `CELERY_TASK_ALWAYS_EAGER=false`. This keeps real Upstash Redis + Celery async task queuing operational on a single 512 MB free container without burning Upstash's 500k/mo command quota on idle gossip/heartbeats.
  - **Honest `₹0` Limitations:** (1) Render Free sleeps after 15m of HTTP inactivity, so the embedded worker pauses while sleeping and processes queued tasks on the next HTTP wake-up; (2) Celery Beat periodic scheduling is omitted in `₹0` embedded mode so idle polling never exhausts Upstash commands (use `POST /api/v1/jobs/maintenance/run` or separate worker/Beat when upgraded); (3) *Alternative inside `₹0` / No-CC:* Run separate API + Celery Worker services on **Railway Free** (`512 MB` RAM each, sleeps after 5–10m idle), keeping `CELERY_TASK_ALWAYS_EAGER=false`.
- **Expected Cost:** **`₹0 / $0/month`** initially (no credit card, zero AWS spending).
- **After Free Tier / Scaling Cost:** `$7–$14/month` (if upgrading Render Web + Worker to always-on Starter) or `$5–$10/month` on Railway Hobby, plus any storage/DB usage above free quotas.

---

### Architecture B — **Lowest-Cost Always-On Full Worker Stack (Recommended Production-Lite)**
- **Frontend:** Cloudflare Pages (`https://<project>.pages.dev`) — `$0/mo`.
- **Backend API + Celery Worker + Celery Beat:** **Railway Hobby** (`$5/mo` minimum plan, includes `$5` usage credit; supports separate `backend`, `celery-worker`, and `celery-beat` services without sleeping!) — `~$5–$10/mo` (requires credit card).
  - *(Alternative: Render Starter Web `$7/mo` + Render Starter Worker `$7/mo` = `$14/mo` via `render.yaml`.)*
- **Database:** Neon Free PostgreSQL (`$0` up to 1 GB / 100 CU-hrs) -> Neon Launch (`$19/mo` if needed).
- **Redis Broker:** Upstash Redis (`$0` up to 500k cmds/mo; reduce Celery Beat heartbeat / disable unused periodic polling, or use Railway's internal Redis inside the Hobby `$5` credit).
- **Object Storage:** Cloudflare R2 (`$0` up to 10 GB, **$0 egress**, requires CC) or Backblaze B2 (`$0` up to 10 GB, no CC).
- **Expected Cost:** **`$5–$14/month`** total.

---

## 3. Critical Configuration for Provider-Generated HTTPS Subdomains

When the frontend (`https://<app>.pages.dev`) and backend (`https://<api>.onrender.com` or `https://<api>.up.railway.app`) live on **different parent domains**, browsers treat them as cross-site:
1. Set `COOKIE_SECURE=true` and `COOKIE_SAMESITE=none` so the `HttpOnly` refresh cookie is sent on `POST /api/v1/auth/refresh` and `/auth/logout`.
2. Set `CORS_ORIGINS=["https://<app>.pages.dev"]` (exact HTTPS origin, no trailing slash, no `*`).
3. Set `ALLOWED_HOSTS=["<api>.onrender.com","localhost","127.0.0.1"]` (matching the provider subdomain).
4. Configure **Bucket CORS** on your private Backblaze B2 or Cloudflare R2 bucket allowing `PUT`, `GET`, `HEAD` from `https://<app>.pages.dev` and allowed headers `Content-Type` (so browser direct presigned uploads succeed).
5. Note on Upstash `rediss://`: `backend/app/workers/celery_app.py` automatically configures `ssl_cert_reqs=ssl.CERT_REQUIRED` for `rediss://` URLs.

---

## 4. Exact Environment Variables Required (Architecture A / B)

### Backend Service (`Render` / `Railway`) — see [`.env.zero-cost.example`](../.env.zero-cost.example)
```ini
APP_NAME=CloudVault
APP_ENV=production
API_V1_PREFIX=/api/v1
LOG_LEVEL=INFO
LOG_DESTINATION=stdout
CORS_ORIGINS=["https://<your-frontend>.pages.dev"]
ALLOWED_HOSTS=["<your-backend>.onrender.com"]

JWT_SECRET_KEY=<generate-64-char-random-secret>
COOKIE_SECURE=true
COOKIE_SAMESITE=none

DATABASE_URL=postgresql+psycopg://<user>:<pass>@<neon-host>/<db>?sslmode=require
REDIS_URL=rediss://default:<upstash-pass>@<upstash-host>:6379/0
CELERY_BROKER_URL=rediss://default:<upstash-pass>@<upstash-host>:6379/0
CELERY_RESULT_BACKEND=rediss://default:<upstash-pass>@<upstash-host>:6379/0
# Embedded Celery worker preserves real Redis+Celery queueing on ₹0 single-container hosts
RUN_EMBEDDED_CELERY_WORKER=true
CELERY_TASK_ALWAYS_EAGER=false
CELERY_REDIS_SOCKET_TIMEOUT=5.0
CELERY_BROKER_CONNECT_TIMEOUT=3.0

STORAGE_BACKEND=minio
MINIO_ENDPOINT=s3.<b2-region>.backblazeb2.com
MINIO_PUBLIC_ENDPOINT=s3.<b2-region>.backblazeb2.com
MINIO_REGION=<b2-region>
MINIO_USE_SSL=true
MINIO_BUCKET_NAME=<your-private-bucket-name>
MINIO_APP_ACCESS_KEY=<scoped-key-id>
MINIO_APP_SECRET_KEY=<scoped-application-key>

IDENTITY_PROVIDER=local
TASK_DISPATCH_BACKEND=celery
CLAMAV_ENABLED=false
```

### Frontend Build (`Cloudflare Pages`)
- **Root directory:** `frontend`
- **Build command:** `npm ci && npm run build`
- **Output directory:** `dist`
- **Build env var:** `VITE_API_BASE_URL=https://<your-backend>.onrender.com/api/v1` (and `VITE_APP_NAME=CloudVault`)
- **SPA Routing & Headers:** Cloudflare Pages automatically serves `index.html` for unknown SPA routes (no `404.html` is emitted), and `frontend/public/_headers` applies security headers.

---

## 5. Step-by-Step Deployment Sequence (When You Are Ready)

1. **Provision Database (Neon, `$0`, no CC):** Create a PostgreSQL 16 project and copy the connection URI (`postgresql+psycopg://...?sslmode=require`).
2. **Provision Private Object Storage (Backblaze B2, `$0`, no CC):**
   - Create a **Private** bucket (`cloudvault-private-<unique>`).
   - Create an **Application Key** restricted strictly to that bucket (Read/Write).
   - Add S3-compatible Bucket CORS allowing `PUT`, `GET`, `HEAD` from `https://<your-frontend>.pages.dev` with `AllowedHeaders: ["Content-Type"]`.
3. **Provision Redis (Upstash, `$0`, no CC):** Create 1 free Redis database and copy the `rediss://` URL.
4. **Deploy Backend (`Render` Free Web Service via `render.yaml`):**
   - Connect your GitHub repo (`render.yaml` configures `backend/Dockerfile` with `dockerCommand: /app/scripts/start-render.sh`, running `alembic upgrade head`, lightweight embedded Celery worker, and `uvicorn`).
   - Populate the `sync: false` secrets from `.env.zero-cost.example` and note the generated URL (`https://<backend>.onrender.com`).
5. **Deploy Frontend (`Cloudflare Pages`, `$0`, no CC):**
   - Connect repo (`frontend/`), set `VITE_API_BASE_URL=https://<backend>.onrender.com/api/v1`, and deploy to `https://<frontend>.pages.dev`.
6. **Update Backend `CORS_ORIGINS` & Bucket CORS:** Set `CORS_ORIGINS=["https://<frontend>.pages.dev"]` and verify `GET /api/v1/health`, `GET /api/v1/health/db`, registration, presigned upload, download, background job completion, sharing, and revocation.
