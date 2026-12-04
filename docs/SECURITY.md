# CloudVault — Security Architecture & Hardening (`docs/SECURITY.md`)

For the complete v1.0.0 security documentation covering implemented controls, remaining risks, known limitations, local development considerations, and production deployment requirements, see the primary security document at the repository root:

- [`SECURITY.md`](../SECURITY.md)

## Implemented Security Highlights (Modules 1–10)
- **Authentication & Sessions:** Argon2id password hashing (`argon2-cffi`), short-lived HS256 JWTs in React memory only, SHA-256 hashed rotating `HttpOnly` refresh cookies with reuse detection, double-submit `X-CSRF-Token`, per-IP auth throttling, and per-account login brute-force lockout (`429 Retry-After`).
- **Zero-Trust Authorization:** Deny-by-default central permission service (`authorize_file_action`, `authorize_folder_action`) with `404` IDOR isolation for unrelated accounts and explicit least-privilege grants (`read`, `upload`, `download`, `rename`, `move`, `delete`, `share`).
- **Private Storage & File Inspection:** Private MinIO bucket (`anonymous=none`), least-privilege S3 app credentials (`cloudvault-app-policy.json`), filename/MIME/magic-byte verification, SHA-256 checksums, ClamAV scan status enforcement (with explicit `unavailable` posture when uninstalled), quarantine download blocking, and attachment-forced safe download headers.
- **HTTP & API Hardening:** OWASP response headers (`nosniff`, `DENY` framing, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `CSP`, `no-store` on sensitive endpoints, `HSTS` in TLS/prod mode), `1 MiB` API request body limit (`413`), scrubbed `422` validation errors, and global/public-share rate limiters.
