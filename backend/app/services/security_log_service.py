"""Centralized security audit logging and suspicious repeated-failure detection."""

import time
import uuid
from collections import defaultdict, deque
from threading import Lock

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import get_logger, request_id_ctx
from app.models.activity_log import ActivityLog

security_logger = get_logger("cloudvault.security")


class SecurityFailureTracker:
    """Tracks repeated access denials/auth failures within a sliding window."""

    def __init__(self) -> None:
        self._failures: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def record_failure(self, key: str, *, threshold: int, window_seconds: int) -> int:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._failures[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            bucket.append(now)
            return len(bucket)

    def reset(self) -> None:
        with self._lock:
            self._failures.clear()


security_failure_tracker = SecurityFailureTracker()


def record_security_event(
    db: Session | None,
    *,
    user_id: uuid.UUID | None,
    action: str,
    outcome: str,
    detail: str,
    category: str = "security",
    file_id: uuid.UUID | None = None,
    ip_address: str | None = None,
    track_suspicious: bool = False,
) -> None:
    """Emit structured security JSON log and persist ActivityLog audit entry.

    Never records raw passwords, JWTs, cookies, or share secrets.
    """
    req_id = request_id_ctx.get()

    log_fn = security_logger.warning if outcome in {"denied", "warning"} else security_logger.info
    log_fn(
        "Security audit event: %s (%s)",
        action,
        outcome,
        extra={
            "extra_fields": {
                "event_category": category,
                "event_action": action,
                "outcome": outcome,
                "user_id": str(user_id) if user_id else None,
                "file_id": str(file_id) if file_id else None,
                "ip_address": ip_address,
                "detail": detail[:250],
            }
        },
    )

    if db is not None and user_id is not None:
        db.add(
            ActivityLog(
                user_id=user_id,
                file_id=file_id,
                category=category,
                action=action[:64],
                outcome=outcome[:24],
                detail=detail[:500],
                ip_address=ip_address[:64] if ip_address else None,
                request_id=req_id[:64] if req_id else None,
            )
        )

    if track_suspicious and outcome == "denied":
        settings = get_settings()
        subject_key = f"user:{user_id}" if user_id else f"ip:{ip_address or 'unknown'}"
        count = security_failure_tracker.record_failure(
            subject_key,
            threshold=settings.SECURITY_FAILURE_ALERT_THRESHOLD,
            window_seconds=settings.SECURITY_FAILURE_WINDOW_SECONDS,
        )
        if count >= settings.SECURITY_FAILURE_ALERT_THRESHOLD:
            alert_detail = (
                f"Suspicious repeated access denials detected ({count} denials within "
                f"{settings.SECURITY_FAILURE_WINDOW_SECONDS}s)."
            )
            security_logger.warning(
                "Security alert: suspicious repeated failures",
                extra={
                    "extra_fields": {
                        "event_category": "security",
                        "event_action": "suspicious_repeated_failures",
                        "outcome": "warning",
                        "user_id": str(user_id) if user_id else None,
                        "ip_address": ip_address,
                        "failure_count": count,
                    }
                },
            )
            if db is not None and user_id is not None:
                db.add(
                    ActivityLog(
                        user_id=user_id,
                        file_id=None,
                        category="security",
                        action="suspicious_repeated_failures",
                        outcome="warning",
                        detail=alert_detail[:500],
                        ip_address=ip_address[:64] if ip_address else None,
                        request_id=req_id[:64] if req_id else None,
                    )
                )

    if db is not None and user_id is not None:
        db.commit()
