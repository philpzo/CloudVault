"""StorageQuota SQLAlchemy model tracking per-user storage allowance."""

import uuid
from datetime import datetime, timezone

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class StorageQuota(Base):
    """Per-user storage quota allocation and usage."""

    __tablename__ = "storage_quotas"
    __table_args__ = (
        CheckConstraint("max_storage_bytes >= 0", name="ck_storage_quotas_max_nonneg"),
        CheckConstraint("used_storage_bytes >= 0", name="ck_storage_quotas_used_nonneg"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    max_storage_bytes: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
    )
    used_storage_bytes: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
        default=0,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )

    user = relationship("User", back_populates="storage_quota")
