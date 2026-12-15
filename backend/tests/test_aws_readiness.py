"""Module 11 tests for AWS readiness adapters, Lambda handler, CloudWatch, and IAM templates."""

from datetime import datetime, timedelta, timezone
import json
import logging
from pathlib import Path
from types import SimpleNamespace
import uuid

from alembic import command
from alembic.config import Config
from cryptography.hazmat.primitives.asymmetric import rsa
import jwt
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
import yaml

from app.adapters.identity import (
    CognitoIdentityAdapter,
    LocalIdentityAdapter,
    get_identity_adapter,
)
from app.adapters.queue import (
    CeleryTaskDispatcher,
    SQSTaskDispatcher,
    get_task_dispatcher,
)
from app.adapters.storage import (
    AWSS3StorageAdapter,
    MinIOStorageAdapter,
    StorageAdapterError,
    get_storage_adapter_for_settings,
)
from app.core.config import Settings, get_settings
from app.core.logging import CloudWatchJsonFormatter, aws_request_id_ctx
from app.core.security import TokenValidationError
from app.database.session import reset_db_state
from app.lambda_handler import api_handler, sqs_worker_handler

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def test_local_defaults_remain_preserved() -> None:
    """Default settings continue selecting local MinIO, local JWT auth, Celery, and stdout."""
    settings = Settings(
        MINIO_APP_ACCESS_KEY="local-app",
        MINIO_APP_SECRET_KEY="local-secret",
    )
    assert settings.STORAGE_BACKEND == "minio"
    assert settings.IDENTITY_PROVIDER == "local"
    assert settings.TASK_DISPATCH_BACKEND == "celery"
    assert settings.LOG_DESTINATION == "stdout"
    assert isinstance(get_identity_adapter(settings), LocalIdentityAdapter)
    assert isinstance(get_task_dispatcher(settings), CeleryTaskDispatcher)
    assert isinstance(get_storage_adapter_for_settings(settings), MinIOStorageAdapter)


def test_aws_s3_adapter_kms_presigning_and_public_access_guard() -> None:
    """AWSS3StorageAdapter enforces SSE-KMS presigned PUT headers, safe GET headers, and PAB checks."""
    captured_calls: list[tuple[str, dict]] = []

    kms_arn = "arn:aws:kms:us-east-1:123456789012:key/test-key-id"

    class StubS3Client:
        def __init__(self, *, block_all: bool = True, sse_alg: str = "aws:kms") -> None:
            self.block_all = block_all
            self.sse_alg = sse_alg

        def head_bucket(self, **kwargs):
            captured_calls.append(("head_bucket", kwargs))
            return {}

        def get_public_access_block(self, **kwargs):
            return {
                "PublicAccessBlockConfiguration": {
                    "BlockPublicAcls": True,
                    "IgnorePublicAcls": True,
                    "BlockPublicPolicy": True,
                    "RestrictPublicBuckets": self.block_all,
                }
            }

        def get_bucket_encryption(self, **kwargs):
            return {
                "ServerSideEncryptionConfiguration": {
                    "Rules": [
                        {
                            "ApplyServerSideEncryptionByDefault": {
                                "SSEAlgorithm": self.sse_alg,
                                "KMSMasterKeyID": kms_arn,
                            },
                            "BucketKeyEnabled": True,
                        }
                    ]
                }
            }

        def put_object(self, **kwargs):
            captured_calls.append(("put_object", kwargs))
            return {"ETag": '"abc123"'}

        def generate_presigned_url(self, ClientMethod: str, Params: dict, ExpiresIn: int, HttpMethod: str):
            captured_calls.append(("presign", {"method": ClientMethod, "params": Params, "exp": ExpiresIn}))
            return f"https://s3.us-east-1.amazonaws.com/{Params['Bucket']}/{Params['Key']}?X-Amz-Expires={ExpiresIn}"

    settings = Settings(
        STORAGE_BACKEND="aws_s3",
        AWS_REGION="us-east-1",
        AWS_S3_BUCKET_NAME="cloudvault-private-staging-123456789012",
        AWS_KMS_KEY_ID=kms_arn,
        AWS_S3_PRESIGNED_KMS_ENFORCED=True,
    )
    adapter = AWSS3StorageAdapter(settings, client_override=StubS3Client(block_all=True))
    adapter.ensure_bucket_exists()

    upload = adapter.generate_presigned_upload_url(
        "users/u1/f1/doc.pdf",
        content_type="application/pdf",
        expires_in_seconds=180,
    )
    assert upload.required_headers["Content-Type"] == "application/pdf"
    assert upload.required_headers["x-amz-server-side-encryption"] == "aws:kms"
    assert upload.required_headers["x-amz-server-side-encryption-aws-kms-key-id"] == kms_arn

    adapter.put_object("thumbnails/u1/f1.png", b"png-bytes", content_type="image/png")
    put_call = [c for c in captured_calls if c[0] == "put_object"][0][1]
    assert put_call["ServerSideEncryption"] == "aws:kms"
    assert put_call["SSEKMSKeyId"] == kms_arn

    dl_url = adapter.generate_presigned_download_url(
        "users/u1/f1/doc.pdf",
        filename='bad"\r\n;name.pdf',
        expires_in_seconds=120,
    )
    assert "X-Amz-Expires=120" in dl_url
    get_call = [c for c in captured_calls if c[0] == "presign" and c[1]["method"] == "get_object"][0][1]
    assert get_call["params"]["ResponseContentType"] == "application/octet-stream"
    assert "\r" not in get_call["params"]["ResponseContentDisposition"]
    assert ";" not in get_call["params"]["ResponseContentDisposition"].split("filename=")[1]

    insecure_adapter = AWSS3StorageAdapter(settings, client_override=StubS3Client(block_all=False))
    with pytest.raises(StorageAdapterError, match="Block Public Access"):
        insecure_adapter.ensure_bucket_exists()


def test_cognito_identity_adapter_rs256_validation_and_claims() -> None:
    """CognitoIdentityAdapter validates RS256 issuer, token_use, and client_id offline cleanly."""
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()

    settings = Settings(
        IDENTITY_PROVIDER="cognito",
        AWS_REGION="us-east-1",
        AWS_COGNITO_USER_POOL_ID="us-east-1_TestPool123",
        AWS_COGNITO_CLIENT_ID="test-client-app-id",
    )
    adapter = CognitoIdentityAdapter(settings, signing_key_override=public_key)
    assert adapter.provider_name == "cognito"
    assert adapter.issuer == "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_TestPool123"

    now = datetime.now(timezone.utc)
    valid_token = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "iss": adapter.issuer,
            "client_id": "test-client-app-id",
            "token_use": "access",
            "email": "cognito.user@example.com",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=10)).timestamp()),
        },
        private_key,
        algorithm="RS256",
    )
    claims = adapter.verify_access_token(valid_token)
    assert claims.provider == "cognito"
    assert claims.email == "cognito.user@example.com"
    assert claims.token_use == "access"

    wrong_client_token = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "iss": adapter.issuer,
            "client_id": "other-app-id",
            "token_use": "access",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=10)).timestamp()),
        },
        private_key,
        algorithm="RS256",
    )
    with pytest.raises(TokenValidationError, match="client_id"):
        adapter.verify_access_token(wrong_client_token)

    expired_token = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "iss": adapter.issuer,
            "client_id": "test-client-app-id",
            "token_use": "access",
            "iat": int((now - timedelta(hours=2)).timestamp()),
            "exp": int((now - timedelta(hours=1)).timestamp()),
        },
        private_key,
        algorithm="RS256",
    )
    with pytest.raises(TokenValidationError):
        adapter.verify_access_token(expired_token)


def test_sqs_dispatcher_worker_handler_and_lambda_api_handler(tmp_path: Path, monkeypatch) -> None:
    """SQSTaskDispatcher, sqs_worker_handler, Mangum api_handler, and CloudWatch formatter work cleanly."""
    sent: list[dict] = []

    class StubSQS:
        def send_message(self, **kwargs):
            sent.append(kwargs)
            return {"MessageId": "sqs-msg-1"}

    settings = Settings(
        TASK_DISPATCH_BACKEND="sqs",
        AWS_REGION="us-east-1",
        AWS_SQS_QUEUE_URL="https://sqs.us-east-1.amazonaws.com/123456789012/cloudvault-processing.fifo",
    )
    dispatcher = SQSTaskDispatcher(settings, sqs_client=StubSQS())
    msg_id = dispatcher.dispatch_file_processing("11111111-1111-1111-1111-111111111111")
    assert msg_id == "sqs-msg-1"
    body = json.loads(sent[0]["MessageBody"])
    assert body["task"] == "cloudvault.process_uploaded_file"
    assert sent[0]["MessageGroupId"] == "11111111-1111-1111-1111-111111111111"

    # CloudWatch formatter captures aws_request_id
    formatter = CloudWatchJsonFormatter(service_name="cloudvault", environment="staging")
    token = aws_request_id_ctx.set("lambda-req-999")
    try:
        log_record = logging.LogRecord(
            name="cloudvault.test",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="Lambda event OK",
            args=(),
            exc_info=None,
        )
        formatted = json.loads(formatter.format(log_record))
        assert formatted["aws_request_id"] == "lambda-req-999"
        assert formatted["severity"] == "INFO"
        assert formatted["service"] == "cloudvault"
    finally:
        aws_request_id_ctx.reset(token)

    # Lambda HTTP API v2 event via Mangum -> GET /api/v1/health
    http_event = {
        "version": "2.0",
        "routeKey": "GET /api/v1/health",
        "rawPath": "/api/v1/health",
        "rawQueryString": "",
        "headers": {"host": "api.vault.example.com"},
        "requestContext": {
            "http": {
                "method": "GET",
                "path": "/api/v1/health",
                "protocol": "HTTP/1.1",
                "sourceIp": "127.0.0.1",
            }
        },
        "isBase64Encoded": False,
    }
    resp = api_handler(http_event, SimpleNamespace(aws_request_id="aws-invoke-42"))
    assert resp["statusCode"] == 200
    assert json.loads(resp["body"]) == {"status": "healthy", "application": "CloudVault"}
    headers_lower = {k.lower(): v for k, v in resp["headers"].items()}
    assert headers_lower["x-content-type-options"] == "nosniff"
    assert headers_lower["x-frame-options"] == "DENY"

    # SQS worker handler processes valid batch record & reports failed record ID cleanly
    db_path = tmp_path / "sqs_worker_test.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    monkeypatch.setenv("DATABASE_URL", db_url)
    monkeypatch.setenv("MINIO_APP_ACCESS_KEY", "test-app")
    monkeypatch.setenv("MINIO_APP_SECRET_KEY", "test-secret")
    get_settings.cache_clear()
    reset_db_state()

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")

    sqs_event = {
        "Records": [
            {
                "messageId": "m-good",
                "body": json.dumps({"task": "cloudvault.cleanup_expired_shares"}),
            },
            {
                "messageId": "m-bad",
                "body": json.dumps(
                    {"task": "cloudvault.process_uploaded_file", "file_id": "not-a-uuid"}
                ),
            },
        ]
    }
    sqs_res = sqs_worker_handler(sqs_event, SimpleNamespace(aws_request_id="sqs-batch-1"))
    assert sqs_res == {"batchItemFailures": [{"itemIdentifier": "m-bad"}]}
    reset_db_state()
    get_settings.cache_clear()


def test_aws_iam_policies_and_templates_are_least_privilege_and_valid() -> None:
    """Validate IAM policy templates contain no wildcard admin actions and AWS YAML specs load cleanly."""
    iam_dir = PROJECT_ROOT / "infrastructure" / "aws" / "iam"
    policy_files = sorted(iam_dir.glob("*.json"))
    assert len(policy_files) == 3

    for pfile in policy_files:
        doc = json.loads(pfile.read_text(encoding="utf-8"))
        assert doc["Version"] == "2012-10-17"
        for stmt in doc["Statement"]:
            actions = stmt["Action"] if isinstance(stmt["Action"], list) else [stmt["Action"]]
            if stmt["Effect"] == "Allow":
                assert "*" not in actions
                assert "s3:*" not in actions
                assert "kms:*" not in actions
                assert stmt["Resource"] != "*"

    apigw = yaml.safe_load(
        (PROJECT_ROOT / "infrastructure" / "aws" / "api-gateway-http-api.yaml").read_text(
            encoding="utf-8"
        )
    )
    assert apigw["openapi"] == "3.0.1"
    assert "/api/v1/{proxy+}" in apigw["paths"]

    sam_raw = (PROJECT_ROOT / "infrastructure" / "aws" / "template.yaml").read_text(
        encoding="utf-8"
    )
    assert "AWS::Serverless::HttpApi" in sam_raw
    assert "AWS::S3::Bucket" in sam_raw
    assert "AWS::KMS::Key" in sam_raw
    assert "BlockPublicAcls: true" in sam_raw


def test_enqueue_file_processing_uses_sqs_when_configured(tmp_path: Path, monkeypatch) -> None:
    """enqueue_file_processing dispatches through SQSTaskDispatcher when TASK_DISPATCH_BACKEND='sqs'."""
    from types import SimpleNamespace
    from app.adapters import queue as queue_mod
    from app.models import FileRecord, StorageQuota, User
    from app.workers.tasks import enqueue_file_processing

    db_path = tmp_path / "sqs_enqueue_test.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    monkeypatch.setenv("DATABASE_URL", db_url)
    get_settings.cache_clear()
    reset_db_state()

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")

    engine = create_engine(db_url, connect_args={"check_same_thread": False}, future=True)
    SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)

    dispatched: list[tuple[str, bool]] = []

    class StubDispatcher:
        def dispatch_file_processing(self, file_id: str, *, force: bool = False) -> str:
            dispatched.append((file_id, force))
            return "sqs-msg-999"

    monkeypatch.setattr(queue_mod, "get_task_dispatcher", lambda _s: StubDispatcher())

    with SessionLocal() as db:
        user = User(
            full_name="SQS Tester",
            email="sqs.tester@example.com",
            password_hash="argon2-placeholder",
            account_status="active",
        )
        db.add(user)
        db.flush()
        db.add(StorageQuota(user_id=user.id, max_storage_bytes=1024 * 1024, used_storage_bytes=0))
        rec = FileRecord(
            owner_id=user.id,
            original_filename="brief.pdf",
            sanitized_filename="brief.pdf",
            object_key=f"users/{user.id}/brief.pdf",
            mime_type="application/pdf",
            extension=".pdf",
            category="documents",
            declared_size_bytes=100,
            status="active",
            upload_expires_at=datetime.now(timezone.utc) + timedelta(minutes=5),
        )
        db.add(rec)
        db.commit()

        sqs_settings = Settings(
            TASK_DISPATCH_BACKEND="sqs",
            AWS_REGION="us-east-1",
            AWS_SQS_QUEUE_URL="https://sqs.us-east-1.amazonaws.com/123456789012/cloudvault",
        )
        task_id = enqueue_file_processing(db, record=rec, settings=sqs_settings, force=True)
        assert task_id == "sqs-msg-999"
        assert dispatched == [(str(rec.id), True)]
        assert rec.processing_status == "queued"
        assert rec.scan_status == "pending"
        assert rec.last_task_id == "sqs-msg-999"

    engine.dispose()
    reset_db_state()
    get_settings.cache_clear()


def test_deps_uses_identity_adapter_when_cognito_enabled(tmp_path: Path, monkeypatch) -> None:
    """get_current_user resolves user through CognitoIdentityAdapter when IDENTITY_PROVIDER='cognito'."""
    from fastapi.security import HTTPAuthorizationCredentials
    from starlette.requests import Request
    from app.adapters.identity import IdentityClaims
    from app.api import deps as deps_mod
    from app.models import StorageQuota, User

    db_path = tmp_path / "cognito_deps_test.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    monkeypatch.setenv("DATABASE_URL", db_url)
    get_settings.cache_clear()
    reset_db_state()

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")

    engine = create_engine(db_url, connect_args={"check_same_thread": False}, future=True)
    SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)

    with SessionLocal() as db:
        user = User(
            full_name="Cognito User",
            email="cognito.user@example.com",
            password_hash="argon2-placeholder",
            account_status="active",
        )
        db.add(user)
        db.flush()
        db.add(StorageQuota(user_id=user.id, max_storage_bytes=1024 * 1024, used_storage_bytes=0))
        db.commit()

        class StubIdentityAdapter:
            def verify_access_token(self, token: str) -> IdentityClaims:
                assert token == "cognito-rs256-jwt"
                return IdentityClaims(
                    subject="cognito-sub-external-id",
                    email="cognito.user@example.com",
                    full_name="Cognito User",
                    provider="cognito",
                    token_use="access",
                    raw_claims={"sub": "cognito-sub-external-id"},
                )

        monkeypatch.setattr(deps_mod, "get_identity_adapter", lambda _s: StubIdentityAdapter())
        req = Request({"type": "http", "method": "GET", "path": "/api/v1/auth/me", "headers": []})
        creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials="cognito-rs256-jwt")
        resolved = deps_mod.get_current_user(
            request=req,
            credentials=creds,
            db=db,
            settings=Settings(
                IDENTITY_PROVIDER="cognito",
                AWS_COGNITO_USER_POOL_ID="us-east-1_Pool",
                AWS_COGNITO_CLIENT_ID="client-123",
            ),
        )
        assert resolved.id == user.id
        assert resolved.email == "cognito.user@example.com"

    engine.dispose()
    reset_db_state()
    get_settings.cache_clear()


def test_minio_adapter_supports_https_backblaze_b2_s3v4_endpoint() -> None:
    """MinIOStorageAdapter cleanly targets Backblaze B2 HTTPS S3-compatible endpoints."""
    from app.adapters.storage import MinIOStorageAdapter

    settings = Settings(
        _env_file=None,
        STORAGE_BACKEND="minio",
        MINIO_ENDPOINT="s3.us-west-004.backblazeb2.com",
        MINIO_PUBLIC_ENDPOINT="s3.us-west-004.backblazeb2.com",
        MINIO_REGION="us-west-004",
        MINIO_BUCKET_NAME="cloudvault-private-prod",
        MINIO_APP_ACCESS_KEY="b2-key-id-example",
        MINIO_APP_SECRET_KEY="b2-app-key-example",
        MINIO_USE_SSL=True,
    )
    adapter = MinIOStorageAdapter(settings)
    upload = adapter.generate_presigned_upload_url(
        "users/u1/f1/report.pdf",
        content_type="application/pdf",
        expires_in_seconds=120,
    )
    download_url = adapter.generate_presigned_download_url(
        "users/u1/f1/report.pdf",
        filename="report.pdf",
        expires_in_seconds=120,
    )
    assert upload.upload_url.startswith("https://s3.us-west-004.backblazeb2.com/cloudvault-private-prod/")
    assert "X-Amz-Algorithm=AWS4-HMAC-SHA256" in upload.upload_url
    assert download_url.startswith("https://s3.us-west-004.backblazeb2.com/cloudvault-private-prod/")
