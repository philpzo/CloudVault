# CloudVault — AWS Pre-Deployment Security Checklist (`AWS_SECURITY_CHECKLIST.md`)

**Companion Document:** See [`SECURITY.md`](../SECURITY.md) for application-level security controls and remaining risks.

---

## 1. IAM & Access Governance
- [ ] Replace placeholder variables (`${AWS_ACCOUNT_ID}`, `${ENVIRONMENT}`, `${KMS_KEY_ID}`) in `infrastructure/aws/iam/*.json`.
- [ ] Verify Lambda and Worker execution roles use dedicated IAM policies (`lambda-execution-policy.json`, `worker-sqs-execution-policy.json`) with **no** `AdministratorAccess`, `PowerUserAccess`, or `"Action": "*"`.
- [ ] Confirm KMS permissions enforce `"kms:ViaService": "s3.<region>.amazonaws.com"` condition on application roles.
- [ ] Enable AWS Account S3 Public Access Block globally as well as on every CloudVault bucket (`BlockPublicAcls`, `IgnorePublicAcls`, `BlockPublicPolicy`, `RestrictPublicBuckets`).

## 2. Encryption & Secrets Management
- [ ] Store `DATABASE_URL` and any signing secrets in **AWS Secrets Manager** (never Lambda environment plain text for passwords/secrets).
- [ ] Verify CMK `EnableKeyRotation: true` is active on `CloudVaultStorageKey`.
- [ ] Confirm `AWS_S3_PRESIGNED_KMS_ENFORCED=true` and S3 bucket policy denies `s3:PutObject` calls lacking `x-amz-server-side-encryption: aws:kms` and non-TLS (`aws:SecureTransport: false`).
- [ ] Ensure `COOKIE_SECURE=true`, `COOKIE_SAMESITE=strict` (or `lax`), and `APP_ENV=production` so Swagger/OpenAPI docs are disabled (`404`) and HSTS is emitted.

## 3. Domain, HTTPS & Edge Protection
- [ ] Issue ACM TLS certificates in `us-east-1` (CloudFront) and API Gateway region with TLS 1.2+ minimum security policy.
- [ ] Configure CloudFront Origin Access Control (OAC) with `frontend-cloudfront-oac-s3-policy.json` blocking all direct S3 website/HTTP access.
- [ ] Restrict API Gateway & S3 bucket CORS `AllowedOrigins` strictly to your HTTPS CloudFront domain (no `*` wildcard origins).
- [ ] Attach AWS WAFv2 to CloudFront and API Gateway with rate-based rules and managed core rule sets.

## 4. Database, Network & Malware Scanning
- [ ] Deploy RDS / Aurora PostgreSQL strictly in isolated **private VPC subnets** (`PubliclyAccessible: false`) accepting inbound port `5432` only from the API/Worker security groups.
- [ ] Configure **Redis-backed or API Gateway-level rate limiting** so throttling state applies across all concurrent Lambda warm instances (replacing process-local rate limit reliance).
- [ ] Decide malware posture before launch: deploy ClamAV ECS/Lambda container with automated `freshclam` signature updates (`CLAMAV_ENABLED=true`), and document quarantine/alerting workflow in CloudWatch.
- [ ] Verify automated CloudWatch Alarms for `ProcessingDLQ` depth > 0, CloudTrail API logging, S3 access logs, and RDS backups / PITR restore testing.
