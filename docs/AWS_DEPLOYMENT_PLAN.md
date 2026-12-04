# CloudVault — AWS Deployment Plan (`AWS_DEPLOYMENT_PLAN.md`)

**Scope:** Step-by-step migration blueprint for deploying CloudVault to AWS **only after explicit project approval**. No AWS resources have been provisioned.

---

## 1. Required AWS Services
- **Networking:** Amazon VPC with private isolated subnets (RDS, ECS ClamAV, Lambda ENIs) + VPC Endpoints for S3, KMS, SQS, Secrets Manager, and CloudWatch Logs.
- **Data & Storage:** Amazon RDS for PostgreSQL (or Aurora Serverless v2) + RDS Proxy; two private Amazon S3 buckets (`cloudvault-private-<env>-<acct>`, `cloudvault-web-<env>-<acct>`); AWS KMS CMK with annual key rotation enabled.
- **Compute & Queueing:** AWS Lambda (`cloudvault-api`, `cloudvault-worker`), Amazon API Gateway HTTP API, Amazon SQS (`cloudvault-processing`, `cloudvault-processing-dlq`), Amazon EventBridge Scheduler (triggering periodic cleanup/reconciliation).
- **Identity & Edge:** Amazon Cognito User Pool, Amazon CloudFront Distribution with Origin Access Control (OAC), AWS Certificate Manager (ACM) TLS certificate, Amazon Route 53 DNS, optional AWS WAFv2.
- **Security & Monitoring:** AWS Secrets Manager, IAM Least-Privilege Roles (`infrastructure/aws/iam/`), Amazon CloudWatch Logs & Alarms.

---

## 2. Deployment Sequence (Safe Phased Rollout)

1. **Phase 1 — Foundation, Secrets & KMS:**
   - Provision VPC/subnets and NAT/VPC Endpoints.
   - Create the KMS CMK (`EnableKeyRotation: true`) and store `DATABASE_URL` + `JWT_SECRET_KEY` (if local fallback retained) in AWS Secrets Manager.
2. **Phase 2 — Database & Alembic Schema Migration:**
   - Provision RDS PostgreSQL / Aurora Serverless v2 inside private subnets with automated backups (`BackupRetentionPeriod >= 7`) and encryption at rest.
   - Run `alembic upgrade head` once from an ephemeral VPC bastion / CodeBuild runner inside the private VPC to create tables `0001`–`0006`.
3. **Phase 3 — S3 Buckets, SQS Queues & IAM Roles:**
   - Deploy `CloudVaultPrivateBucket` (`BlockPublicAcls/Policy/Ignore/Restrict = true`, SSE-KMS default, CORS allowing only CloudFront custom domain) and `ProcessingQueue` + `ProcessingDLQ`.
   - Attach `infrastructure/aws/iam/lambda-execution-policy.json` and `worker-sqs-execution-policy.json` (substituting `${AWS_ACCOUNT_ID}`, `${AWS_REGION}`, `${KMS_KEY_ID}`, `${ENVIRONMENT}`).
4. **Phase 4 — Cognito User Pool Configuration:**
   - Provision Cognito User Pool + App Client (disable client secret for SPA PKCE flow; configure password policy >= 10 chars with mixed classes; enable MFA enforcement if required).
5. **Phase 5 — Lambda Functions & API Gateway:**
   - Package `backend/` (plus Linux `manylinux` wheels for `cryptography`, `argon2-cffi`, `pillow`, `psycopg`) via `sam build --use-container` using `infrastructure/aws/template.yaml`.
   - Deploy API Lambda (`app.lambda_handler.api_handler`) + Worker Lambda (`app.lambda_handler.sqs_worker_handler`) + EventBridge 15-min schedules.
   - Import/bind API Gateway HTTP API (`infrastructure/aws/api-gateway-http-api.yaml`) with custom domain & ACM certificate.
6. **Phase 6 — Frontend S3 + CloudFront + ACM Domain:**
   - Build Vite production bundle (`VITE_API_BASE_URL=https://api.<domain>/api/v1 npm run build`).
   - Upload `frontend/dist/` to `CloudVaultFrontendBucket`, attach `frontend-cloudfront-oac-s3-policy.json`, configure CloudFront distribution with ACM TLS certificate (`us-east-1`), SPA 403/404 -> `/index.html` fallback, and custom domain DNS (`A/AAAA` alias in Route 53).
7. **Phase 7 — Post-Deploy Smoke Checks & Monitoring:**
   - Verify `/api/v1/health` and `/api/v1/health/db` pass, run non-destructive presigned upload/download smoke test, confirm anonymous S3 GET fails `403`, and enable CloudWatch Alarms (Lambda 5xx, SQS DLQ depth > 0, RDS connections/CPU, Cognito anomalous sign-in failures).

---

## 3. Target Environment Variables (AWS Runtime)

| Variable | Value / Source |
|---|---|
| `APP_ENV` | `production` |
| `STORAGE_BACKEND` | `aws_s3` |
| `IDENTITY_PROVIDER` | `cognito` (or `local` during transition) |
| `TASK_DISPATCH_BACKEND` | `sqs` |
| `LOG_DESTINATION` | `cloudwatch_json` |
| `AWS_REGION` | Target AWS region (e.g. `us-east-1`) |
| `AWS_S3_BUCKET_NAME` | `cloudvault-private-<env>-<account>` |
| `AWS_KMS_KEY_ID` | KMS CMK Key ARN |
| `AWS_S3_PRESIGNED_KMS_ENFORCED` | `true` |
| `AWS_COGNITO_USER_POOL_ID` / `CLIENT_ID` | Cognito User Pool & App Client IDs |
| `AWS_SQS_QUEUE_URL` | `ProcessingQueue` URL |
| `DATABASE_URL` | Retrieved from AWS Secrets Manager at cold start or IAM DB auth |
| `COOKIE_SECURE` | `true` |
| `CORS_ORIGINS` | `["https://vault.example.com"]` |

---

## 4. Backup, Recovery & Monitoring
- **RDS / Aurora Backups:** Automated daily snapshots + Point-in-Time Recovery (PITR) transaction logs retained according to compliance targets (`>= 7–35 days`), encrypted with KMS.
- **S3 Durability & Recovery:** Bucket versioning enabled (`VersioningConfiguration: Enabled`) + lifecycle rules expiring noncurrent versions/aborted multipart uploads after 7–30 days; optional cross-region replication for disaster recovery.
- **CloudWatch Monitoring:** `CloudWatchJsonFormatter` logs `aws_request_id`, `request_id`, `severity`, and `service` to `/aws/lambda/cloudvault-*` (30+ day retention). Alarms should fire immediately on `ProcessingDLQ` `ApproximateNumberOfMessagesVisible > 0`, HTTP `5XX` rate spikes, and repeated denied/quarantine security events.
