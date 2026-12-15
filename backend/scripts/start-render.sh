#!/bin/sh
set -eu

# Run PostgreSQL migrations before accepting traffic.
alembic upgrade head

CELERY_PID=""
UVICORN_PID=""
cleanup() {
  if [ -n "${UVICORN_PID}" ] && kill -0 "${UVICORN_PID}" 2>/dev/null; then
    kill -TERM "${UVICORN_PID}" 2>/dev/null || true
  fi
  if [ -n "${CELERY_PID}" ] && kill -0 "${CELERY_PID}" 2>/dev/null; then
    kill -TERM "${CELERY_PID}" 2>/dev/null || true
  fi
  wait || true
}
trap cleanup EXIT INT TERM

# Preserve real Redis + Celery background processing on single-container free tiers
# without gossip/mingle/heartbeat chatter that drains Upstash Free command limits.
if [ "${RUN_EMBEDDED_CELERY_WORKER:-false}" = "true" ] \
  && [ "${CELERY_TASK_ALWAYS_EAGER:-false}" != "true" ] \
  && { [ -n "${CELERY_BROKER_URL:-}" ] || [ -n "${REDIS_URL:-}" ]; }; then
  celery -A app.workers.celery_app:celery_app worker \
    --loglevel=info \
    --concurrency=1 \
    --without-gossip \
    --without-mingle \
    --without-heartbeat \
    --max-tasks-per-child=50 &
  CELERY_PID=$!
fi

uvicorn app.main:app \
  --host 0.0.0.0 \
  --port "${PORT:-8000}" \
  --proxy-headers \
  --forwarded-allow-ips="${FORWARDED_ALLOW_IPS:-*}" &
UVICORN_PID=$!
wait "${UVICORN_PID}"
