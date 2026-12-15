#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# CloudVault — Option 1 VPS Production Deployment Script
# Run on the target Ubuntu 22.04/24.04 VPS from the repository root after
# populating `.env.production` (copied from `.env.production.example`).
# ==============================================================================

if [ ! -f ".env.production" ]; then
  echo "[ERROR] .env.production not found. Copy .env.production.example to .env.production and configure real secrets."
  exit 1
fi

if grep -qE "REPLACE_WITH_|change_me" .env.production; then
  echo "[ERROR] .env.production still contains placeholder values (REPLACE_WITH_ or change_me)."
  exit 1
fi

echo "[1/4] Validating Docker Compose production configuration..."
docker compose --env-file .env.production -f infrastructure/docker-compose.prod.yml config --quiet

echo "[2/4] Building and starting CloudVault production stack (auto-runs Alembic migrations)..."
docker compose --env-file .env.production -f infrastructure/docker-compose.prod.yml up -d --build

echo "[3/4] Waiting for backend health checks..."
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:8000/api/v1/health >/dev/null 2>&1 && curl -fsS http://127.0.0.1:8000/api/v1/health/db >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo "[4/4] Verifying local container health..."
curl -fsS http://127.0.0.1:8000/api/v1/health
echo ""
curl -fsS http://127.0.0.1:8000/api/v1/health/db
echo ""
curl -fsS http://127.0.0.1:8080/healthz
echo ""
docker compose --env-file .env.production -f infrastructure/docker-compose.prod.yml ps
echo "CloudVault containers are up. Configure Caddy with infrastructure/caddy/Caddyfile for HTTPS."
