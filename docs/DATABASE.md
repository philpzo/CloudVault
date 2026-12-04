# CloudVault — Database Documentation (Module 2)

**Engine:** PostgreSQL 16 (via SQLAlchemy 2.0 + `psycopg` v3)  
**Migrations:** Alembic (`backend/alembic/`)

---

## 1. Schema Overview

All tables use **UUID primary keys** and **timezone-aware UTC timestamps** (`TIMESTAMP WITH TIME ZONE` in PostgreSQL).

### 1.1 `users`
Stores registered user accounts and Argon2id password hashes.

| Column | Type | Constraints / Indexes | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Generated via `uuid.uuid4` |
| `full_name` | `VARCHAR(120)` | `NOT NULL` | Trimmed display name |
| `email` | `VARCHAR(320)` | `NOT NULL`, `UNIQUE`, `INDEX (ix_users_email)` | Normalized lowercase email |
| `password_hash` | `VARCHAR(255)` | `NOT NULL` | Argon2id PHC hash (`argon2-cffi`); plain-text never stored |
| `account_status` | `VARCHAR(32)` | `NOT NULL`, `INDEX (ix_users_account_status)` | Default `"active"` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | UTC creation time |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | UTC last-update time |

### 1.2 `refresh_sessions`
Stores rotated refresh-token sessions using SHA-256 hashes (raw opaque refresh tokens are never persisted).

| Column | Type | Constraints / Indexes | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Session identifier |
| `user_id` | `UUID` | `NOT NULL`, `FK -> users.id ON DELETE CASCADE`, `INDEX (ix_refresh_sessions_user_id)` | Owner user ID |
| `token_hash` | `VARCHAR(64)` | `NOT NULL`, `UNIQUE`, `INDEX (ix_refresh_sessions_token_hash)` | SHA-256 hex digest of refresh token |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL`, `INDEX (ix_refresh_sessions_expires_at)` | Session expiration timestamp |
| `revoked_at` | `TIMESTAMPTZ` | `NULLABLE` | Populated on rotation, logout, or reuse detection |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | UTC issuance timestamp |

Additional composite index: `ix_refresh_sessions_user_active (user_id, revoked_at)`.

### 1.3 `storage_quotas`
Tracks per-user storage allowance and consumption.

| Column | Type | Constraints / Indexes | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Quota row ID |
| `user_id` | `UUID` | `NOT NULL`, `UNIQUE`, `FK -> users.id ON DELETE CASCADE`, `INDEX (ix_storage_quotas_user_id)` | One quota record per user |
| `max_storage_bytes` | `BIGINT` | `NOT NULL`, `CHECK (max_storage_bytes >= 0)` | Initialized from `DEFAULT_STORAGE_QUOTA_BYTES` |
| `used_storage_bytes` | `BIGINT` | `NOT NULL`, `CHECK (used_storage_bytes >= 0)` | Initialized to `0` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | UTC last-update time |

### 1.4 `folders` (Module 4)
Stores nested user-owned folder hierarchies (`parent_id` self-referential foreign key with `ON DELETE RESTRICT` and cycle detection).

| Column | Type | Constraints / Indexes | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Folder identifier |
| `owner_id` | `UUID` | `NOT NULL`, `FK -> users.id ON DELETE CASCADE`, `INDEX (ix_folders_owner_id)` | Owner user ID |
| `parent_id` | `UUID` | `NULLABLE`, `FK -> folders.id ON DELETE RESTRICT`, `INDEX (ix_folders_parent_id)` | `NULL` represents Vault Root |
| `name` | `VARCHAR(120)` | `NOT NULL` | Sanitized folder name (unique per sibling) |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | UTC timestamps |

Composite index: `ix_folders_owner_parent (owner_id, parent_id)`.

### 1.5 `files`
Stores private object metadata, folder placement (`folder_id`), category, declared/actual sizes, and upload lifecycle status (`pending`, `active`, `failed`, `deleted`).

| Column | Type | Constraints / Indexes | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | File identifier |
| `owner_id` | `UUID` | `NOT NULL`, `FK -> users.id ON DELETE CASCADE`, `INDEX (ix_files_owner_id)` | Owner user ID |
| `folder_id` | `UUID` | `NULLABLE`, `FK -> folders.id ON DELETE RESTRICT`, `INDEX (ix_files_folder_id)` | Optional parent folder |
| `original_filename` | `VARCHAR(255)` | `NOT NULL` | Cleaned original display name |
| `sanitized_filename` | `VARCHAR(255)` | `NOT NULL` | Safe storage filename |
| `object_key` | `VARCHAR(512)` | `NOT NULL`, `UNIQUE`, `INDEX (ix_files_object_key)` | `users/{owner_id}/{file_id}/{sanitized_filename}` |
| `mime_type` | `VARCHAR(128)` | `NOT NULL` | Canonical MIME type |
| `extension` | `VARCHAR(16)` | `NOT NULL` | Lowercase extension |
| `category` | `VARCHAR(32)` | `NOT NULL`, `INDEX (ix_files_category)` | `documents`, `images`, `archives`, `code` |
| `declared_size_bytes` | `BIGINT` | `NOT NULL`, `CHECK (> 0)` | Client-declared size |
| `actual_size_bytes` | `BIGINT` | `NULLABLE`, `CHECK (> 0)` | Verified MinIO `ContentLength` |
| `etag` | `VARCHAR(128)` | `NULLABLE` | Object storage ETag |
| `status` | `VARCHAR(32)` | `NOT NULL`, `INDEX (ix_files_status)` | `pending`, `active`, `quarantined`, `failed`, `deleted` |
| `failure_reason` | `VARCHAR(255)` | `NULLABLE` | Populated if verification, upload, or malware scan fails |
| `processing_status` | `VARCHAR(32)` | `NOT NULL`, `INDEX (ix_files_processing_status)` | `queued`, `processing`, `completed`, `failed`, `unavailable` |
| `scan_status` | `VARCHAR(32)` | `NOT NULL`, `INDEX (ix_files_scan_status)` | `pending`, `scanning`, `clean`, `infected`, `unavailable`, `failed` |
| `processing_error` | `VARCHAR(500)` | `NULLABLE` | Worker/scan failure or unavailable message |
| `processing_attempts` | `INTEGER` | `NOT NULL` | Retry/execution counter |
| `last_task_id` | `VARCHAR(128)` | `NULLABLE` | Celery task UUID |
| `processed_at` / `scanned_at` | `TIMESTAMPTZ` | `NULLABLE` | Async inspection & scan completion timestamps |
| `thumbnail_object_key` | `VARCHAR(512)` | `NULLABLE` | Private MinIO object key (`thumbnails/<user>/<file>.png`) |
| `image_width` / `image_height` | `INTEGER` | `NULLABLE` | Extracted image pixel dimensions |
| `sha256_checksum` | `VARCHAR(64)` | `NULLABLE` | Verified SHA-256 hex digest of stored object |
| `upload_expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Presigned upload expiry |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | UTC timestamps |
| `completed_at` | `TIMESTAMPTZ` | `NULLABLE` | UTC activation timestamp |

Composite indexes: `ix_files_owner_status (owner_id, status)`, `ix_files_owner_folder_status (owner_id, folder_id, status)`.

### 1.6 `resource_permissions` (Module 5)
Stores explicit zero-trust permission grants (`read`, `upload`, `download`, `rename`, `move`, `delete`, `share`) on files or folders.

| Column | Type | Constraints / Indexes | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Permission grant ID |
| `owner_id` | `UUID` | `NOT NULL`, `FK -> users.id ON DELETE CASCADE`, `INDEX` | Resource owner |
| `grantee_user_id` | `UUID` | `NOT NULL`, `FK -> users.id ON DELETE CASCADE`, `INDEX` | Authorized recipient |
| `resource_type` | `VARCHAR(16)` | `NOT NULL` | `file` or `folder` |
| `resource_id` | `UUID` | `NOT NULL`, `INDEX` | Target resource UUID |
| `action` | `VARCHAR(24)` | `NOT NULL` | `PermissionAction` enum value |
| `is_active` | `BOOLEAN` | `NOT NULL`, `INDEX` | `false` when revoked |
| `expires_at` | `TIMESTAMPTZ` | `NULLABLE` | Optional expiration |
| `created_at` / `revoked_at` | `TIMESTAMPTZ` | `NOT NULL` / `NULLABLE` | UTC audit timestamps |

Composite lookup index: `ix_resource_permissions_lookup (grantee_user_id, resource_type, resource_id, action, is_active)`.

### 1.7 `shares` (Module 6)
Stores expiring, immediately revocable share links using SHA-256 hashes of cryptographically random tokens (raw tokens are never persisted).

| Column | Type | Constraints / Indexes | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Share ID |
| `file_id` | `UUID` | `NOT NULL`, `FK -> files.id ON DELETE CASCADE`, `INDEX` | Target file |
| `owner_id` | `UUID` | `NOT NULL`, `FK -> users.id ON DELETE CASCADE`, `INDEX` | Share creator |
| `token_hash` | `VARCHAR(64)` | `NOT NULL`, `UNIQUE`, `INDEX (ix_shares_token_hash)` | SHA-256 hex digest of raw token |
| `token_prefix` | `VARCHAR(16)` | `NOT NULL` | Masked UI display prefix |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | UTC creation timestamp |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL`, `INDEX (ix_shares_expires_at)` | Expiration timestamp |
| `revoked_at` | `TIMESTAMPTZ` | `NULLABLE` | Populated immediately on revocation |
| `recipient_email` | `VARCHAR(320)` | `NULLABLE`, `INDEX (ix_shares_recipient_email)` | Optional normalized recipient restriction |
| `access_count` | `INTEGER` | `NOT NULL` | Incremented on validated proxy download |
| `last_accessed_at` | `TIMESTAMPTZ` | `NULLABLE` | Timestamp of latest download |
| `status` | `VARCHAR(24)` | `NOT NULL`, `INDEX (ix_shares_status)` | `active`, `expired`, `revoked` |

Composite index: `ix_shares_owner_status (owner_id, status)`.

### 1.8 `activity_logs`
Records file upload, access, permission changes, denied attempts, and suspicious repeated-failure alerts (`outcome`: `success`, `denied`, `warning`; `ip_address`; `request_id`).
Records file upload and security verification events per user.

| Column | Type | Constraints / Indexes | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Log ID |
| `user_id` | `UUID` | `NOT NULL`, `FK -> users.id ON DELETE CASCADE`, `INDEX (ix_activity_logs_user_id)` | Actor user ID |
| `file_id` | `UUID` | `NULLABLE`, `FK -> files.id ON DELETE SET NULL`, `INDEX (ix_activity_logs_file_id)` | Associated file |
| `category` | `VARCHAR(32)` | `NOT NULL`, `INDEX (ix_activity_logs_category)` | `upload`, `security`, etc. |
| `action` | `VARCHAR(64)` | `NOT NULL` | `file_uploaded`, `upload_signature_rejected`, `upload_aborted`, etc. |
| `detail` | `VARCHAR(500)` | `NOT NULL` | Human-readable summary |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `INDEX (ix_activity_logs_created_at)` | UTC timestamp |

Composite index: `ix_activity_logs_user_created (user_id, created_at)`.

---

## 2. Alembic Migration Commands

Run from `backend/` with `.venv` activated and `DATABASE_URL` configured in `.env`:

```powershell
# Apply all migrations to PostgreSQL
alembic upgrade head

# Check current migration revision
alembic current

# Inspect generated PostgreSQL DDL without connecting
alembic upgrade head --sql

# Create a new autogenerated migration in future modules
alembic revision --autogenerate -m "describe_change"
```

---

## 3. Health & Error Handling

- `GET /api/v1/health/db` runs `SELECT 1` via `check_database_health()` and returns `200 OK` (`{"status":"healthy","database":"connected"}`) or `503 Service Unavailable`.
- `SQLAlchemyError` and `IntegrityError` exceptions are intercepted centrally in `backend/app/core/exceptions.py`, returning safe JSON envelopes (`DATABASE_CONFLICT` / `DATABASE_UNAVAILABLE`) without leaking SQL or schema details.
