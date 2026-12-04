# CloudVault — Security Architecture & Test Report (Module 5)

**Project:** CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System  
**Module:** 5 — Zero-Trust Authorization and Access Control

---

## 1. Zero-Trust Authorization Model

CloudVault enforces **deny-by-default** authorization across every file, folder, storage, and permission endpoint via [`permission_service.py`](file:///d:/PROJECTS/Projects/cloudvault/backend/app/services/permission_service.py) and [`permissions.py`](file:///d:/PROJECTS/Projects/cloudvault/backend/app/core/permissions.py).

Every protected operation verifies:
1. **Authenticated Identity:** Validated Bearer JWT (`sub`, `exp`, `iat`, `iss`, `aud`, `jti`, `type == "access"`) with active `User.account_status == "active"`. Client-supplied `owner_id` or `object_key` fields are rejected (`ConfigDict(extra="forbid")`).
2. **Resource Existence & State:** Verifies the target `FileRecord` or `Folder` exists and is in an allowed lifecycle state (`active` for read/download/rename/move/delete/share; `pending` for upload completion).
3. **Requested Action (`PermissionAction`):** `read`, `upload`, `download`, `rename`, `move`, `delete`, `share`.
4. **Ownership or Active Explicit Grant (`ResourcePermission`):** Owners hold full rights on valid states; non-owners are denied unless an active, unexpired `ResourcePermission` row matches `(grantee_user_id, resource_type, resource_id, action)`.
5. **IDOR Protection:** Unrelated users receive `404 Not Found` (preventing resource ID enumeration), while grantees lacking a specific higher-privilege action receive `403 Forbidden`.

---

## 2. Storage & Presigned URL Controls

- MinIO bucket `cloudvault-private` enforces `anonymous=none` (no public read/write).
- Backend connects using least-privilege application credentials (`MINIO_APP_ACCESS_KEY` / `MINIO_APP_SECRET_KEY`) restricted by [`cloudvault-app-policy.json`](file:///d:/PROJECTS/Projects/cloudvault/infrastructure/minio/cloudvault-app-policy.json).
- No permanent object URLs are ever exposed. Signed URLs are issued only after authorization and bounded by `MAX_PRESIGNED_EXPIRE_SECONDS=900` (15 minutes max; default `300s`).

---

## 3. Security Audit Logging & Suspicious Failure Detection

Implemented in [`security_log_service.py`](file:///d:/PROJECTS/Projects/cloudvault/backend/app/services/security_log_service.py):
- Records structured JSON logs (`cloudvault.security`) and `ActivityLog` rows with `outcome` (`success`, `denied`, `warning`), `ip_address`, and `request_id`.
- Tracks repeated denials per user/IP via `SecurityFailureTracker` and emits `suspicious_repeated_failures` alerts when `SECURITY_FAILURE_ALERT_THRESHOLD` (default `5`) is reached within `SECURITY_FAILURE_WINDOW_SECONDS` (`300s`).
- Sensitive data (passwords, JWTs, cookies, raw refresh/share tokens) is never written to logs or `ActivityLog`.

---

## 4. Module 5 Security Test Report

Executed in [`backend/tests/test_zero_trust_security.py`](file:///d:/PROJECTS/Projects/cloudvault/backend/tests/test_zero_trust_security.py):

| Security Control Tested | Expected Behavior | Result |
|---|---|---|
| Two-user file isolation (read, download, rename, move, delete) | User A denied (`404`) accessing User B's files; denial logged | Verified PASS |
| Unauthorized share & permission grant by non-owner | Denied (`404`) + denial audit logged | Verified PASS |
| Explicit least-privilege grant (`read` + `download` only) | Grantee can read & download (`200`), denied (`403`) on rename/delete/share | Verified PASS |
| Immediate permission revocation (`DELETE /permissions/{id}`) | Access immediately revoked (`403`/`404`) | Verified PASS |
| Missing, tampered, and expired JWT tokens | Rejected (`401`) on files, folders, and permissions | Verified PASS |
| Altered / malformed UUIDs and forged `owner_id` / `object_key` | Rejected (`422` / `404`) | Verified PASS |
| Suspicious repeated failure alert trigger | `suspicious_repeated_failures` (`outcome=warning`) persisted | Verified PASS |
| Secret non-leakage in `ActivityLog` | Passwords and raw JWTs absent from all audit entries | Verified PASS |
| Private storage anonymous access & TTL upper bound | Anonymous GET rejected (`403`); `Settings(PRESIGNED_DOWNLOAD_EXPIRE_SECONDS=3600)` raises `ValidationError` | Verified PASS |
