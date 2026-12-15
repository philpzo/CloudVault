# CloudVault — Security Review (`docs/SECURITY_REVIEW.md`)

**Assessment Date:** 2026-12-14  
**Reviewer Role:** Principal Security Engineer  
**Scope:** Application source code, configuration, dependencies, container images, and AWS IAM/SAM blueprints.

> **Penetration Test Notice:** Automated security integration tests (`test_security_hardening.py`, `test_zero_trust_security.py`) and dependency audits were executed, but **no external third-party penetration test was performed**.

---

## 1. Control-by-Control Audit Results

| Control Area | Verification Evidence | Status |
|---|---|---|
| **Password Hashing** | Argon2id (`time_cost=3`, `memory_cost=32768`, `parallelism=2`) with constant-time dummy verification on unknown emails (`backend/app/core/security.py`, `services/auth_service.py`) | **PASS** |
| **JWT Validation** | PyJWT `HS256` pinned (`alg: none` rejected), `iss`/`aud`/`iat`/`exp`/`jti`/`type="access"` required (`decode_access_token`); RS256 JWKS support wired for Cognito (`adapters/identity.py`, `api/deps.py`) | **PASS** |
| **Refresh Token Rotation** | CSPRNG opaque token stored as SHA-256 hash (`refresh_sessions`), atomic rotation, reuse detection revoking all user sessions, `HttpOnly` cookie scoped to `/api/v1/auth` | **PASS** |
| **CSRF Protection** | Double-submit `X-CSRF-Token` constant-time check (`secrets.compare_digest`) enforced on `/auth/refresh` and `/auth/logout` | **PASS** |
| **CORS & Host Hardening** | Explicit `CORS_ORIGINS` allowlist (wildcard `*` rejected in production config), restricted methods/headers, `TrustedHostMiddleware` supported via `ALLOWED_HOSTS` | **PASS** |
| **HTTP Security Headers** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `COOP: same-origin`, `CORP: same-site`, `CSP`, `Cache-Control: no-store` on sensitive endpoints, `HSTS` in production/secure mode | **PASS** |
| **Rate Limiting & Lockout** | Per-IP auth rate limit (`429`), per-account brute-force login lockout (`429`), public share rate limit (`429`), global API rate limit (`429`), bounded `MAX_TRACKED_KEYS = 10_000` eviction in `SlidingWindowRateLimiter` | **PASS** (Single-node in-memory; multi-replica requires Redis rate limiter) |
| **Zero-Trust Authorization** | Deny-by-default `authorize_file_action` / `authorize_folder_action`, server-side actor derivation from JWT, `404` IDOR concealment, `extra="forbid"` mass-assignment rejection | **PASS** |
| **File & Object Security** | Filename traversal/control-char rejection, extension/MIME allowlist, magic-byte & UTF-8 payload inspection, server-side size/quota checks, random UUID `object_key`s, private bucket (`anonymous=none`), short-lived presigned URLs (`<= 900s`) | **PASS** |
| **Share Link Security** | CSPRNG `cv_sh_*` tokens stored only as SHA-256 hashes, expiry checked dynamically, immediate revocation (`410 Gone`), optional recipient restriction, `attachment` proxy streaming (`no-store`, `nosniff`, `noopen`) | **PASS** |
| **Error & Log Hygiene** | Validation `input` field scrubbed from `422` responses; secrets/passwords/tokens excluded from `ActivityLog` and logs; `/docs` & `/redoc` disabled in `APP_ENV=production` | **PASS** |
| **Container & Network Hardening** | Non-root `cloudvault` / `nginx` users, `read_only: true` + `no-new-privileges` in `docker-compose.prod.yml`, PostgreSQL & Redis unexposed to host network in prod | **PASS** |
| **Dependency Vulnerabilities** | `npm audit --omit=dev` -> `0` runtime vulnerabilities (3 dev-only findings in `vitest`/`tinypool`). Python packages pinned in `backend/requirements.txt` (`pip-audit` not installed offline) | **PARTIAL** |
| **Malware Scanning (ClamAV)** | `clamd` `INSTREAM` protocol & quarantine blocking verified with ephemeral mock TCP daemon; real ClamAV daemon disabled (`CLAMAV_ENABLED=false`) by default | **PARTIAL** |

---

## 2. Production Security Must-Haves

1. Deploy only behind HTTPS TLS termination with `APP_ENV=production`, `COOKIE_SECURE=true`, and explicit HTTPS `CORS_ORIGINS` + `ALLOWED_HOSTS`.
2. Never reuse local `.env` secrets; inject rotated credentials via Secrets Manager or host secret files (`0600`).
3. Keep PostgreSQL, Redis, and object storage private (no public DB/Redis ports; S3 Block Public Access enabled).
4. Enable Redis-backed distributed rate limiting before scaling the API beyond 1 replica.
5. Enable ClamAV (`--profile malware-scan` with >= 2 GB dedicated RAM) if active malware scanning is required in production.
