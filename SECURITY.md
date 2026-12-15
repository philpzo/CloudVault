# CloudVault Security Architecture & Hardening (`SECURITY.md`)

**Product:** CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System  
**Current Version:** 1.0.0 (Modules 1–10 Local-First Release)

> **Security Posture Disclaimer:** No connected software system can be guaranteed completely secure or invulnerable. CloudVault applies defense-in-depth engineering controls, and real security depends equally on deployment configuration, infrastructure isolation, secret rotation, dependency patching, and runtime monitoring.

---

## 1. Implemented Security Controls

### 1.1 Authentication & Session Security
- **Password Hashing:** Passwords are hashed using **Argon2id** (`argon2-cffi`, time cost `3`, memory cost `32768 KiB`, parallelism `2`) with constant-time verification against a dummy Argon2 hash when an email does not exist to mitigate user-enumeration timing leaks, plus transparent rehashing on login when parameters upgrade (`password_needs_rehash`).
- **Password Complexity Enforcement:** Registration rejects passwords shorter than 10 characters, longer than 128 characters, or missing uppercase, lowercase, digit, or special character classes.
- **Short-Lived JWT Access Tokens:** Access tokens are signed with `HS256` (`PyJWT`) with pinned `algorithms=[JWT_ALGORITHM]` (blocking `alg: none` and algorithm confusion), strict issuer (`iss`), audience (`aud`), issued-at (`iat`), expiration (`exp`), `jti`, and `type="access"` validation. Tokens expire after 15 minutes (`ACCESS_TOKEN_EXPIRE_MINUTES`) and are kept strictly in React memory (never `localStorage` or `sessionStorage`).
- **Refresh Session Rotation & Reuse Detection:** Refresh tokens use high-entropy CSPRNG values (`secrets.token_urlsafe(48)`), stored in PostgreSQL strictly as **SHA-256 hashes**. Every refresh rotates the session (`RefreshSession.revoked_at` set atomically) and delivers the token inside an `HttpOnly`, `SameSite` cookie protected by double-submit `X-CSRF-Token` constant-time comparison (`secrets.compare_digest`). Reusing a previously rotated token triggers immediate session family revocation (`revoke_all_user_sessions`).
- **Brute-Force & Rate-Limiting Controls:**
  - Per-IP sliding-window throttling (`enforce_auth_rate_limit`) on `/auth/register`, `/auth/login`, and `/auth/refresh`.
  - Per-account sliding-window login failure lockout (`LOGIN_FAILURE_MAX_ATTEMPTS=5`, `LOGIN_FAILURE_WINDOW_SECONDS=300`) that emits `429 Too Many Requests` (`Retry-After`) and logs `login_brute_force_locked` audit alerts regardless of client IP rotation.

### 1.2 API & Network Protections
- **Security Headers Middleware:** All API responses emit `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-site`, `Content-Security-Policy` (`default-src 'none'; frame-ancestors 'none'` on API routes), `Cache-Control: no-store` on authentication, share, permission, and activity endpoints, and `Strict-Transport-Security` when TLS / production mode is active.
- **Strict CORS Configuration:** Explicit origin allowlist (`CORS_ORIGINS`), `allow_methods` restricted to `GET, POST, PUT, PATCH, DELETE, OPTIONS`, `allow_headers` restricted to `Authorization, Content-Type, X-CSRF-Token, X-Request-ID, Accept` (no wildcard headers).
- **Request Body Size Limits:** Middleware enforces `MAX_API_REQUEST_BYTES` (`1 MiB`) before JSON parsing (`413 PAYLOAD_TOO_LARGE`) since file binaries bypass the API server and upload directly via short-lived signed MinIO URLs.
- **Public Share & Global API Rate Limits:** Sliding-window limits protect `/api/v1/public/shares/{token}` and `/download` (`PUBLIC_SHARE_RATE_LIMIT_MAX_ATTEMPTS=60/min`) as well as authenticated API endpoints (`API_RATE_LIMIT_MAX_REQUESTS=300/min`, excluding `/api/v1/health`).
- **Safe Error Handling & Input Validation:** FastAPI/Pydantic schemas set `extra="forbid"` to prevent mass-assignment, validation handlers strip `"input"` fields so passwords/tokens are never echoed back in `422` errors or logs, and SQLAlchemy/storage handlers return normalized JSON envelopes without internal stack traces or SQL strings. OpenAPI `/docs` and `/redoc` are automatically disabled when `APP_ENV=production`.
- **SQL Injection Resistance:** All relational queries use SQLAlchemy 2.0 ORM and bound query expressions (zero string-interpolated SQL).

### 1.3 Zero-Trust Authorization & Object Storage Security
- **Central Deny-by-Default Engine:** Every file, folder, share, permission, dashboard, and background job endpoint derives the actor solely from the validated `Bearer` JWT (`get_current_user`) and verifies active account state, resource existence, ownership or explicit active `ResourcePermission` (`PermissionAction`), and resource lifecycle state (`active` vs `pending`/`quarantined`/`deleted`). Cross-user probes receive `404 Not Found` to prevent IDOR enumeration.
- **Private Bucket & Short-Lived Presigned URLs:** MinIO bucket `cloudvault-private` uses `anonymous=none` (no public read/list) and separates root admin credentials from the scoped least-privilege application IAM policy (`infrastructure/minio/cloudvault-app-policy.json`). Signed URLs enforce `s3v4` signatures and short expiration caps (`<= 900s`). Signed download URLs set `ResponseContentDisposition=attachment` and `ResponseContentType=application/octet-stream`.
- **Multi-Layer File Validation:** Filenames reject control characters and traversal segments (`../`, `/`, `\`); extensions and MIME types follow a strict allowlist (`ALLOWED_FILE_RULES`); uploaded objects undergo leading magic-byte & UTF-8 content inspection (rejecting `.exe`, `.html`, `.svg`, or HTML/script payloads disguised as `.txt`/`.csv`/`.json`) plus size verification and SHA-256 digesting.
- **Background Inspection, Malware Quarantine & Safe Previews:**
  - Downloads, share creation, public share downloads, and `/thumbnail` previews reject files whose `scan_status` is `"pending"` or `"scanning"` (`409 Conflict`).
  - ClamAV-detected malware sets `status="quarantined"` and `scan_status="infected"`, reclaims active quota, and blocks owner downloads, share creation, public share access, and thumbnail previews (`403 Forbidden`).
  - Public share streaming downloads force `Content-Disposition: attachment`, sanitized filenames, `X-Content-Type-Options: nosniff`, `X-Download-Options: noopen`, and `Cache-Control: no-store`.

### 1.4 Auditability & Secret Hygiene
- Audit events cover authentication, brute-force lockouts, file/folder operations, permission changes, share creation/revocation/access, and malware quarantine while excluding passwords, JWTs, cookies, and raw share tokens from `ActivityLog.detail`.
- Production startup configuration (`Settings.validate_production_security`) refuses weak/default `JWT_SECRET_KEY` values or `COOKIE_SECURE=false` outside local `development`/`test` modes.

---

## 2. Remaining Risks & Known Limitations

1. **In-Memory Sliding-Window Rate Limiting:** `AuthRateLimiter`, `account_login_lockout`, `public_share_rate_limiter`, and `api_rate_limiter` store counters in per-process memory. In a multi-replica deployment behind a load balancer, rate-limit state is not shared across API workers until backed by Redis (`REDIS_URL`).
2. **ClamAV Absence in Default Windows Development:** ClamAV (`clamd` / `clamscan`) is not installed in the base Windows workspace. Until enabled via Docker (`--profile malware-scan`) or host installation, `scan_status` remains `"unavailable"` and downloads remain allowed (clearly flagged in UI — never reported `"clean"`). Even with ClamAV active, signature-based AV cannot guarantee detection of zero-day payloads or encrypted archive bombs.
3. **Lack of MFA & Account Recovery Flows:** Passwordless/TOTP multi-factor authentication, email verification, and password reset tokens are not yet implemented in the current module scope.
4. **In-Browser Client Cryptography / KMS Integration Deferred:** Storage uses MinIO local volumes without customer-managed KMS envelope encryption (`AWS KMS` / `S3 SSE-KMS` planned for AWS deployment). File bytes on local disk remain protected by OS/MinIO volume access controls rather than per-object client-side encryption.
5. **Host / Toolchain Verification Notes:** Frontend runtime dependencies have `0` vulnerabilities (`npm audit --omit=dev`; 3 dev-only findings exist in `vitest`/`tinypool`). Live Chrome DevTools E2E verification requires launching Chrome with remote debugging enabled (`chrome://inspect/#remote-debugging`); API, unit, Vitest, and real PostgreSQL/SILO/Redis/Celery integration tests have all been executed locally.

---

## 3. Local Development Considerations
- Never commit `.env` or real secrets (`backend/.env` / root `.env` are gitignored).
- Local HTTP origins (`http://localhost:5173`, `http://localhost:8000`) use `COOKIE_SECURE=false` and `MINIO_USE_SSL=false` solely for unencrypted localhost convenience; browsers exempt `localhost` from secure-cookie HTTPS restrictions during local development.
- Swagger `/docs` and `/redoc` remain active when `APP_ENV=development` and disable automatically when `APP_ENV=production`.
- Backend automated tests use an isolated SQLite database and an in-memory `LocalS3ContractAdapter` double; run `pytest` against live Docker PostgreSQL + MinIO + Redis before release.

---

## 4. Production Deployment Requirements

Before deploying CloudVault outside local development, operators **must**:
1. Set `APP_ENV=production`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=strict` (or `lax` if top-level cross-site share redirects are used), and HTTPS-only `CORS_ORIGINS`.
2. Provide a cryptographically generated `JWT_SECRET_KEY` (>= 32 bytes random secret) via Secrets Manager / SSM Parameter Store, and rotate MinIO/AWS IAM keys and database credentials.
3. Terminate TLS at a reverse proxy or load balancer (ALB / Nginx / Cloudflare), passing trusted `X-Forwarded-For` / `X-Forwarded-Proto` headers only from trusted proxy CIDRs.
4. Enforce private VPC subnets for PostgreSQL, Redis (`requirepass` + TLS), MinIO/S3, and ClamAV (`--profile malware-scan`), with TLS (`MINIO_USE_SSL=true`) and S3 bucket public-access block enabled at the account/bucket level.
5. Run automated dependency scanning (`pip-audit`, `npm audit`), container image scanning, and external Redis-backed rate limiting across horizontally scaled API replicas.
