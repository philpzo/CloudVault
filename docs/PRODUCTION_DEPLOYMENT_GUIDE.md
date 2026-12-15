# CloudVault — Production Deployment Guide

This guide covers deploying CloudVault safely to production using either:
1. **Option A (Recommended Containerized Stack):** Managed PostgreSQL + Managed Redis + Amazon S3 (or private TLS S3-compatible storage) + Hardened Docker Compose (`infrastructure/docker-compose.prod.yml`) behind a TLS reverse proxy (Caddy / Nginx / ALB).
2. **Option B (AWS Serverless Blueprint):** Amazon API Gateway HTTP API + AWS Lambda (`Mangum`) + Amazon RDS/Aurora PostgreSQL + Amazon S3 (SSE-KMS) + Amazon SQS + Amazon Cognito + S3/CloudFront (`infrastructure/aws/template.yaml`).

---

## 1. Deployment Architecture Selection & Cost Comparison

| Dimension | Option A: Containerized VPS + Managed S3 (Recommended Starting Prod) | Option B: Full AWS Serverless (`infrastructure/aws/template.yaml`) |
|---|---|---|
| **Compute** | 1x Linux VM (2 vCPU / 4 GB RAM) running FastAPI, Celery Worker, Beat, Nginx SPA | API Gateway HTTP API + Lambda (`api_handler`, `sqs_worker_handler`) + EventBridge |
| **Database** | PostgreSQL 16 (containerized with automated backups, or Managed RDS `db.t4g.micro`) | Amazon RDS PostgreSQL (`db.t4g.micro`+) or Aurora Serverless v2 inside VPC |
| **Object Storage** | Amazon S3 private bucket (SSE-S3/KMS, Block Public Access) | Amazon S3 private bucket + CMK KMS + S3 Bucket Keys |
| **Queue / Workers** | Redis 7 (private Docker network) + Celery Worker & Beat | Amazon SQS + DLQ + Worker Lambda |
| **Estimated Monthly Cost** | ~\$12–\$25/mo on a 2vCPU/4GB VPS + ~\$1–\$5/mo S3 storage/requests (or ~\$25–\$45/mo with Managed RDS) | ~\$35–\$90+/mo (driven primarily by RDS/Aurora ACU minimums, VPC NAT Gateway if used, and KMS CMK) |
| **ClamAV Support** | Easily enabled via `--profile malware-scan` (needs +2 GB RAM) | Requires ECS Fargate sidecar (+\$15–\$30/mo) |
| **Commercial Licensing Note** | Avoid self-hosting `pgsty/silo` commercially without verifying its license; use Amazon S3 or an explicitly licensed S3 provider in production. | Amazon S3 is commercially managed under standard AWS terms. |

---

## 2. Pre-Deployment Checklist (Required Before Launch)

1. Obtain explicit owner approval for any cloud account billing, domain registration, and DNS changes.
2. Generate strong independent production secrets (never reuse `.env` local secrets):
   ```bash
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```
3. Configure `.env.production` from `.env.production.example`:
   - `APP_ENV=production`
   - `COOKIE_SECURE=true`
   - `CORS_ORIGINS=["https://vault.yourdomain.com"]`
   - `ALLOWED_HOSTS=["api.vault.yourdomain.com","vault.yourdomain.com"]`
   - `JWT_SECRET_KEY` (>= 32 random chars)
   - `DATABASE_URL` pointing to production PostgreSQL (SSL enabled for managed DBs)
   - `REDIS_URL` / `CELERY_BROKER_URL` / `CELERY_RESULT_BACKEND` with strong password / TLS (`rediss://`)
   - `CELERY_REDIS_SOCKET_TIMEOUT=5.0` and `CELERY_BROKER_CONNECT_TIMEOUT=3.0`
   - `STORAGE_BACKEND=aws_s3` (with `AWS_S3_BUCKET_NAME`, `AWS_KMS_KEY_ID`, IAM role) OR TLS `minio` endpoint
   - `VITE_API_BASE_URL=https://api.vault.yourdomain.com/api/v1` (build-time only; never place backend secrets in `VITE_*` variables)

---

## 3. Option A — Containerized Production Deployment

1. Copy `.env.production.example` to `.env.production` on the server (`chmod 600 .env.production`).
2. Validate configuration:
   ```bash
   docker compose --env-file .env.production -f infrastructure/docker-compose.prod.yml config --quiet
   ```
3. Build and start services (runs `alembic upgrade head` automatically via the `migrate` service before starting API/workers) using `infrastructure/scripts/deploy-vps.sh`:
   ```bash
   chmod +x infrastructure/scripts/deploy-vps.sh
   ./infrastructure/scripts/deploy-vps.sh
   ```
4. Place a TLS-terminating reverse proxy in front of `127.0.0.1:8080` and `127.0.0.1:8000` using `infrastructure/caddy/Caddyfile` (automatic Let's Encrypt HTTPS):
   - `127.0.0.1:8080` -> `https://vault.yourdomain.com` (frontend SPA)
   - `127.0.0.1:8000` -> `https://api.vault.yourdomain.com` (FastAPI API)
   - Ensure the proxy sets `X-Forwarded-For` and `X-Forwarded-Proto: https` and enforces HTTPS redirects.
5. Do **not** publish ports `5432` or `6379` publicly (`docker-compose.prod.yml` binds them only to the internal `cloudvault_prod_private` Docker network).

---

## 4. Option B — AWS Serverless Deployment

Follow [docs/AWS_DEPLOYMENT_PLAN.md](AWS_DEPLOYMENT_PLAN.md) using `infrastructure/aws/template.yaml`, `infrastructure/aws/api-gateway-http-api.yaml`, and `infrastructure/aws/iam/*.json`.

---

## 5. Post-Deployment Smoke Verification

1. `GET https://api.vault.yourdomain.com/api/v1/health` -> `200 {"status":"healthy","application":"CloudVault"}`
2. `GET https://api.vault.yourdomain.com/api/v1/health/db` -> `200 {"status":"healthy","database":"connected"}`
3. Confirm `GET https://api.vault.yourdomain.com/docs` returns `404` (`APP_ENV=production`).
4. Confirm `Strict-Transport-Security` header is present on responses.
5. Register a verification account, upload a file, verify background processing completes, test share download and immediate revocation (`410 Gone`), verify cross-user isolation (`404`), and remove the verification account afterward.

---

## 6. Rollback Procedure

1. Keep the previous image tag or git commit SHA before deploying.
2. To roll back containers:
   ```bash
   git checkout <previous-release-tag>
   docker compose --env-file .env.production -f infrastructure/docker-compose.prod.yml up -d --build
   ```
3. If a database schema downgrade is required, restore from the pre-deploy PostgreSQL snapshot/dump (`infrastructure/scripts/backup-postgres.sh`) or run `alembic downgrade <target_rev>` only after verifying data compatibility.
