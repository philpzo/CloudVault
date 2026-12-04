# CloudVault — AWS Cost Considerations (`AWS_COST_CONSIDERATIONS.md`)

> **Pricing Disclaimer:** Exact AWS service prices vary by AWS region, usage volume, Free Tier eligibility, Savings Plans, and current AWS rate cards. No fabricated dollar estimates are listed below; consult the **AWS Pricing Calculator** with your measured workload metrics before deploying.

---

## 1. Resource Categories & Primary Cost Drivers

| AWS Service | Billing Dimension / Main Cost Drivers |
|---|---|
| **Amazon S3 (Object & Web Buckets)** | GB-month stored (`Standard` vs `Intelligent-Tiering` for cold archives), `PUT`/`GET`/`HEAD` request count, cross-AZ/internet data transfer out, versioned noncurrent object retention |
| **AWS KMS** | Fixed monthly fee per Customer Managed Key (CMK) plus per-10,000 API call charges (`GenerateDataKey`/`Decrypt` on S3 uploads, downloads, and thumbnails — reduced substantially by enabling **S3 Bucket Keys**, already configured in `infrastructure/aws/template.yaml`) |
| **Amazon CloudFront** | Data transfer out to internet, HTTP/HTTPS request count (invalidations have monthly free tier) |
| **API Gateway HTTP API** | Million requests received + payload sizing increments (HTTP APIs are typically lower cost than REST APIs) |
| **AWS Lambda (API + Worker)** | Number of invocations + GB-seconds duration (`MemorySize` × execution time); direct-to-S3 presigned uploads keep binary transfer time off Lambda |
| **Amazon RDS / Aurora** | **Primary fixed/minimum baseline cost** — instance-hours (RDS `db.t4g.*`) or Aurora Serverless v2 ACU-hours (note ACU minimums even when idle), plus provisioned/consumed GB-month storage and backup snapshots above storage allocation |
| **RDS Proxy (if enabled)** | vCPU-hours allocated continuously while active (often disproportionate for tiny dev environments; consider only when Lambda concurrency exceeds direct DB connection limits) |
| **Amazon SQS** | Per-million API requests (Send/Receive/Delete; standard queues vs FIFO) |
| **Amazon Cognito** | Monthly Active Users (MAUs) above free tier; advanced security features carry per-MAU surcharges |
| **Amazon CloudWatch** | GB ingested (Logs), GB archived, custom metrics, dashboards, and alarms |
| **Optional VPC NAT Gateway / Endpoints** | Hourly NAT Gateway charge + GB processed per AZ (substantial baseline cost if Lambda runs inside private VPC subnets and calls public endpoints without Gateway S3/DynamoDB endpoints or Interface endpoints) |
| **Optional ECS Fargate ClamAV** | Continuous vCPU-hour + memory GB-hour if running `clamd` 24/7 (consider on-demand/auto-scaling or dedicated scan bucket triggers if volume is low) |

---

## 2. Cost-Control Recommendations Before Production Launch
1. Enable **S3 Bucket Keys** (`BucketKeyEnabled: true`, already set in `template.yaml`) to minimize KMS API calls per object.
2. Add S3 Lifecycle policies to **abort incomplete multipart uploads** after 1–2 days and expire deleted/noncurrent object versions after 14–30 days.
3. Attach a **Free S3 Gateway VPC Endpoint** so private VPC Lambdas/containers reach S3 without paying NAT Gateway data-processing charges.
4. Set explicit CloudWatch Log Group retention (`30` days in dev/staging, configured in `template.yaml`) so logs do not accumulate indefinitely.
5. Configure **AWS Budgets** billing alerts at low thresholds before creating RDS, NAT Gateway, or ECS Fargate resources.
