# CloudVault — AWS Serverless Migration Architecture (`AWS_ARCHITECTURE.md`)

**Status:** Migration Readiness Preparation (No paid AWS resources deployed)

---

## 1. Component Mapping (Local Development -> AWS Target Architecture)

| Layer | Local Component (Modules 1–10) | Target AWS Service | Code / Config Boundary |
|---|---|---|---|
| **Frontend Hosting** | Vite + React (`localhost:5173`) | **Amazon S3 (Private) + Amazon CloudFront (OAC)** | Static bundle `dist/`; `infrastructure/aws/iam/frontend-cloudfront-oac-s3-policy.json` |
| **Authentication / Identity** | Argon2id + Local HS256 JWT + Cookie Refresh | **Amazon Cognito User Pools (OIDC/JWKS RS256)** | `backend/app/adapters/identity.py` (`IdentityAdapter`, `CognitoIdentityAdapter`) |
| **Backend API** | FastAPI + Uvicorn (`localhost:8000`) | **Amazon API Gateway HTTP API + AWS Lambda (`Mangum`)** | `backend/app/lambda_handler.py` (`api_handler`), `infrastructure/aws/api-gateway-http-api.yaml` |
| **Private Object Storage** | MinIO (`cloudvault-private`, `localhost:9000`) | **Amazon S3 Private Bucket (4x Public Access Block)** | `backend/app/adapters/storage.py` (`StorageAdapter`, `AWSS3StorageAdapter`) |
| **Object Encryption** | Local MinIO disk volumes | **AWS KMS Customer Managed Key (CMK, SSE-KMS)** | `AWS_KMS_KEY_ID`, `x-amz-server-side-encryption: aws:kms` |
| **Primary Database** | Docker PostgreSQL 16 + SQLAlchemy 2.0 + Alembic | **Amazon RDS for PostgreSQL or Aurora Serverless v2** (+ **RDS Proxy**) | `DATABASE_URL`, `backend/alembic/versions/0001`–`0006` *(Optional future DynamoDB metadata adapter not yet implemented)* |
| **Background Processing** | Redis 7 + Celery Worker & Beat | **Amazon SQS (+ DLQ) + AWS Lambda Worker + EventBridge Scheduler** | `backend/app/adapters/queue.py` (`SQSTaskDispatcher`), `backend/app/lambda_handler.py` (`sqs_worker_handler`) |
| **Malware Scanning** | Optional ClamAV (`clamd` / `clamscan`) | **ECS Fargate ClamAV Scanner / Lambda Container Sidecar** | `backend/app/services/malware_service.py` (`CLAMAV_HOST:3310`) |
| **Observability & Secrets** | Stdout JSON logs + `.env` | **Amazon CloudWatch Logs + AWS Secrets Manager** | `backend/app/core/logging.py` (`CloudWatchJsonFormatter`), `LOG_DESTINATION=cloudwatch_json` |

---

## 2. Target Serverless Request & Data Flows

1. **Static Web App (`S3 + CloudFront`):** Users load the React SPA over HTTPS via CloudFront. Origin Access Control (OAC) keeps the frontend S3 bucket completely private.
2. **Authentication (`Cognito -> API Gateway`):** Users authenticate via Cognito User Pools (Hosted UI / SRP), receiving RS256 OIDC tokens. API Gateway HTTP API validates JWT signatures at the edge and forwards claims to Lambda, where FastAPI/Cognito adapter enforces user account linking and RBAC.
3. **API & File Metadata (`API Gateway -> Lambda -> RDS Proxy -> Aurora/RDS PostgreSQL`):** `Mangum` (`api_handler`) translates HTTP API v2 payloads into ASGI requests. Short-lived connections run through RDS Proxy into private VPC subnets.
4. **Direct-to-S3 KMS-Encrypted Upload:** Clients call `POST /api/v1/files/upload-url`. `AWSS3StorageAdapter` signs an S3v4 `PUT` URL enforcing `ServerSideEncryption="aws:kms"` and `SSEKMSKeyId`, returning required SSE headers. The browser uploads straight to S3 without passing binary payloads through Lambda's payload limits.
5. **Async Inspection (`SQS -> Worker Lambda`):** `POST /api/v1/files/complete` verifies object metadata/magic bytes synchronously, activates the record with `scan_status="pending"`, and enqueues `cloudvault.process_uploaded_file` on SQS (`SQSTaskDispatcher`). The Worker Lambda computes SHA-256, extracts image dimensions/PNG thumbnails, invokes ClamAV (`clamd`) when deployed, and reports partial batch failures safely back to SQS (`ProcessingDLQ` after 3 retries).
6. **Note on Amazon DynamoDB Option:** CloudVault's relational integrity (recursive nested folders, transactional quota updates, multi-filter analytics SQL aggregations, foreign keys across users/permissions/shares) maps naturally to **RDS/Aurora PostgreSQL** via existing SQLAlchemy models. A DynamoDB single-table metadata repository would require rewriting transactional joins and pagination cursors and is intentionally **not** implemented without explicit scope approval.
