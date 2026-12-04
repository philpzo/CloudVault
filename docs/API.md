# CloudVault — API Documentation (Module 2)

**Base Prefix:** `/api/v1`  
**Interactive Docs:** `http://localhost:8000/docs` (Swagger UI) & `http://localhost:8000/redoc`

---

## 1. Health Endpoints

### `GET /api/v1/health`
Returns application liveness status.

**Response (`200 OK`):**
```json
{
  "status": "healthy",
  "application": "CloudVault"
}
```

### `GET /api/v1/health/db`
Executes `SELECT 1` against the configured database.

**Response (`200 OK`):**
```json
{
  "status": "healthy",
  "database": "connected"
}
```

---

## 2. Authentication Endpoints

Browser authentication uses:
- **In-memory short-lived Access JWT** (`Authorization: Bearer <token>`, default 15 minutes)
- **`HttpOnly` Refresh Cookie** (`cloudvault_refresh_token`, scoped to `/api/v1/auth`)
- **Double-submit CSRF Cookie + Header** (`cloudvault_csrf_token` cookie + `X-CSRF-Token` header on `/auth/refresh` and `/auth/logout`)

### `POST /api/v1/auth/register`
Creates a user account, hashes password with Argon2id, allocates default `StorageQuota`, persists a SHA-256 hashed `RefreshSession`, sets auth cookies, and returns an access token.

**Request Body:**
```json
{
  "full_name": "Sujan S",
  "email": "sujan@example.com",
  "password": "StrongPassword@2026"
}
```
- Password rules: 10–128 chars, at least 1 uppercase, 1 lowercase, 1 digit, and 1 special character.
- Email is normalized (`strip().lower()`).
- Responses: `201 Created`, `409 Conflict` (duplicate email), `422 Unprocessable Entity` (validation failure), `429 Too Many Requests` (rate limit).

### `POST /api/v1/auth/login`
Verifies email + Argon2id password hash, issues a short-lived access JWT, sets rotated `HttpOnly` refresh + CSRF cookies.

- Responses: `200 OK`, `401 Unauthorized` (uniform message for invalid email or wrong password), `403 Forbidden` (inactive account), `429 Too Many Requests`.

### `POST /api/v1/auth/refresh`
Requires the `HttpOnly` refresh cookie and matching `X-CSRF-Token` header (`cloudvault_csrf_token`).

- Rotates the active `RefreshSession` (marks previous session `revoked_at` and issues a new token pair).
- **Reuse detection:** Presenting an already-revoked refresh token immediately revokes all active refresh sessions for that user and returns `401 Unauthorized`.
- Responses: `200 OK`, `401 Unauthorized`, `403 Forbidden` (missing/invalid CSRF token).

### `POST /api/v1/auth/logout`
Requires `X-CSRF-Token` when a refresh cookie is present, revokes the `RefreshSession` in PostgreSQL, and clears both cookies.

- Responses: `200 OK` (`{"message": "Logged out successfully."}`), `403 Forbidden` (CSRF mismatch).

### `GET /api/v1/auth/me`
Protected endpoint requiring `Authorization: Bearer <access_token>`. Validates signature, `exp`, `iat`, `iss`, `aud`, `jti`, and `type == "access"`.

- Responses: `200 OK` (returns `UserResponse` including `storage_quota`), `401 Unauthorized`, `403 Forbidden` (inactive account).

---

## 3. Private Object Storage & File Upload Endpoints (Module 3)

All `/files/*` endpoints require `Authorization: Bearer <access_token>` and enforce `owner_id == current_user.id`.

### `POST /api/v1/files/upload-url`
Validates filename, extension allowlist (`.pdf`, `.doc`, `.docx`, `.xlsx`, `.txt`, `.csv`, `.json`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.zip`), MIME consistency, `MAX_UPLOAD_SIZE_BYTES`, and remaining `StorageQuota`. Creates a `pending` `FileRecord` and returns a short-lived S3v4 presigned `PUT` URL targeting `users/{user_id}/{file_id}/{sanitized_filename}` in `cloudvault-private`.

- Responses: `200 OK`, `401 Unauthorized`, `413 Payload Too Large` (oversized or quota exceeded), `422 Unprocessable Entity` (invalid extension, path chars, or MIME mismatch).

### `POST /api/v1/files/complete`
Verifies object existence in MinIO via `head_object`, verifies authoritative byte size (`actual_size == declared_size <= MAX_UPLOAD_SIZE_BYTES`), re-checks `StorageQuota`, reads leading bytes to verify magic-byte file signature, promotes `FileRecord` to `active`, increments `StorageQuota.used_storage_bytes`, and inserts an `ActivityLog` entry. Failed or spoofed uploads delete the MinIO object and mark the record `failed`.

- Responses: `200 OK`, `400 Bad Request` (missing object, expired upload, size mismatch, or spoofed signature), `404 Not Found` (unknown or non-owned `file_id`), `413 Payload Too Large`.

### `POST /api/v1/files/{file_id}/abort`
Cancels a `pending` upload owned by the user, deletes any partial object from MinIO, and marks the record `failed`.

### `GET /api/v1/files`
Lists active files belonging exclusively to the authenticated user with pagination (`page`, `page_size`), filename search (`search`), type/category filtering (`file_type`), folder filtering (`folder_id`, `root_only`), and sorting (`sort_by=name|size|date`, `sort_order=asc|desc`).

### `GET /api/v1/files/{file_id}`
Returns detailed file metadata, folder breadcrumbs, and live `storage_exists` verification from MinIO.

### `GET /api/v1/files/{file_id}/download-url`
Authenticates user ownership, confirms the object exists in MinIO (`409` if missing), records an `access` audit log, and returns a short-lived signed download URL.

### `PATCH /api/v1/files/{file_id}`
Renames a file (`name`, preserving extension rules) or moves it to another user-owned folder (`folder_id`, or `null` for Vault Root).

### `DELETE /api/v1/files/{file_id}`
Deletes the object from MinIO first (aborting cleanly with `503` if MinIO fails so metadata stays consistent), marks the record `deleted`, reclaims `StorageQuota.used_storage_bytes`, and records an audit log.

### `POST /api/v1/files/reconcile`
Reconciles expired pending uploads, detects active records missing from MinIO, and recalculates `StorageQuota.used_storage_bytes`.

### `GET /api/v1/files/activities`
Lists recent upload, access, and security audit entries belonging exclusively to the authenticated user.

---

## 4. Folder Management Endpoints (Module 4)

All `/folders/*` endpoints require `Authorization: Bearer <access_token>` and enforce `owner_id == current_user.id`.

### `POST /api/v1/folders`
Creates a folder at Vault Root (`parent_id=null`) or inside an owned parent folder, enforcing unique sibling names (`409 Conflict`).

### `GET /api/v1/folders`
Lists root folders, child folders (`?parent_id=...`), or all user folders (`?include_all=true`) with subfolder and active file counts.

### `GET /api/v1/folders/{folder_id}`
Returns folder metadata, ancestor `breadcrumbs`, child `subfolders`, and active `files`.

### `PATCH /api/v1/folders/{folder_id}`
Renames or moves a folder (`parent_id: null` moves to root) while walking ancestor chains to prevent self-nesting and circular folder relationships (`400 Bad Request`).

### `DELETE /api/v1/folders/{folder_id}`
Deletes an empty folder; safely refuses non-empty folders (`409 Conflict` with subfolder/file counts).

---

## 5. Zero-Trust Permissions & Security Endpoints (Module 5)

All `/permissions/*` endpoints require `Authorization: Bearer <access_token>` and evaluate deny-by-default authorization.

### `POST /api/v1/permissions/files/{file_id}`
Owner-only endpoint granting an explicit `PermissionAction` (`read`, `upload`, `download`, `rename`, `move`, `delete`, `share`) to another active user by email (`grantee_email`) with optional `expires_at`.

### `GET /api/v1/permissions/files/{file_id}`
Owner-only listing of permission grants on a file.

### `DELETE /api/v1/permissions/{permission_id}`
Owner-only revocation of an active permission grant (`is_active=false`, `revoked_at` timestamp).

### `POST /api/v1/permissions/files/{file_id}/authorize-share`
Evaluates `PermissionAction.SHARE` against ownership, file active state, and explicit grants before allowing share link operations.

---

## 6. Secure File Sharing & Controlled Public Access Endpoints (Module 6)

### `POST /api/v1/shares`
Requires authentication and `PermissionAction.SHARE`. Generates a CSPRNG token (`cv_sh_...`), stores only its SHA-256 `token_hash`, enforces `expires_in_minutes` (`1..43200`) and optional `recipient_email`, and returns the one-time `share_token` and `share_path`.

### `GET /api/v1/shares`
Lists shares belonging exclusively to the authenticated owner with dynamic `active` / `expired` / `revoked` status, access counts, and file metadata.

### `GET /api/v1/shares/{share_id}`
Owner-only detail endpoint for a single share link.

### `DELETE /api/v1/shares/{share_id}`
Owner-only immediate revocation (`revoked_at = now`, `status = "revoked"`).

### `GET /api/v1/public/shares/{token}`
Validates token hash (`404`), revocation (`410`), expiry (`410`), underlying file active status (`404`), and optional `recipient_email` (`401` unauthenticated / `403` wrong account), returning safe metadata without leaking `token_hash`.

### `GET /api/v1/public/shares/{token}/download`
Re-validates all share rules **at download time** and streams the object directly from MinIO through FastAPI (`StreamingResponse`, `Cache-Control: no-store`) while incrementing `access_count` and recording `share_downloaded` in `ActivityLog` — never exposing long-lived direct MinIO URLs.

---

## Dashboard Analytics & Audit Endpoints (Module 7)

All Module 7 analytics and audit endpoints enforce `get_current_user` + `verify_active_actor`, filter strictly by the authenticated owner's PostgreSQL records (`user_id` / `owner_id`), and never leak cross-user files, counts, passwords, JWTs, or share tokens.

### `GET /api/v1/dashboard/summary`
Calculates real database metrics for the authenticated user:
- `total_files`, `total_folders`
- `storage_used_bytes`, `storage_max_bytes`, `storage_available_bytes`
- `active_shares`, `expired_shares`, `revoked_shares`
- `recent_uploads_count`, `recent_downloads_count`, `security_alerts_count` (rolling 7 days)
- `recent_activity`: up to 8 newest `ActivityLog` items belonging to the user.

### `GET /api/v1/dashboard/recent-files`
Accepts `limit` (`1..50`, default `8`) and returns the newest active files owned by the authenticated user ordered by `completed_at` / `created_at`.

### `GET /api/v1/dashboard/storage`
Aggregates active file counts and byte sums grouped by `category` (`documents`, `images`, `archives`, `code`), alongside authoritative `used_bytes`, `max_bytes`, `available_bytes`, and `usage_percent`.

### `GET /api/v1/activity`
Paginated (`page`, `page_size`) user audit log endpoint supporting `category` (`auth`, `upload`, `access`, `share`, `revoke`, `security`), `outcome` (`success`, `denied`, `warning`), `action`, and `search` filters over `ActivityLog` entries (`user_registered`, `login_success`, `login_failed`, `logout`, `file_uploaded`, `file_download_url_issued`, `share_downloaded`, `file_renamed`, `file_moved`, `file_deleted`, `folder_created`, `folder_renamed`, `folder_moved`, `share_created`, `share_revoked`, and denied access records).

---

## Background Processing & Malware Scanning Endpoints (Module 8)

### `GET /api/v1/files/{file_id}/thumbnail`
Authorizes `PermissionAction.READ` (`active` non-quarantined files only) and streams the worker-generated PNG thumbnail from private object storage (`Cache-Control: private, max-age=300`).

### `POST /api/v1/files/{file_id}/reprocess`
Owner-only endpoint (`PermissionAction.UPLOAD`) to re-enqueue asynchronous inspection, SHA-256 checksum calculation, image thumbnail generation, and malware scanning via Celery.

### `GET /api/v1/jobs/worker-status`
Authenticated status check returning live Celery worker ping status and honest ClamAV readiness (`clamav_enabled`, `clamav_installed`, `clamav_reachable`, `clamav_mode`, `clamav_detail`).

### `POST /api/v1/jobs/maintenance/run`
Authenticated workspace maintenance endpoint invoking storage reconciliation and expired share status cleanup (`status = "expired"`).

### Quarantine & Pending-Scan Download Gates
- Files with `scan_status` in `("pending", "scanning")` return `409 Conflict` on download URL generation, share creation, and public share downloads until background scanning completes.
- Files marked `status = "quarantined"` (`scan_status = "infected"`) return `403 Forbidden` on owner downloads and public share access, are excluded from active quota totals, and remain flagged for owner deletion.
- When ClamAV is not installed/enabled, `scan_status` is set to `"unavailable"` (never falsely `"clean"`).
