"""Create shares table for controlled expiring and revocable file links.

Revision ID: 0005_file_shares
Revises: 0004_zero_trust_permissions
Create Date: 2026-12-04 15:30:00+00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0005_file_shares"
down_revision: Union[str, Sequence[str], None] = "0004_zero_trust_permissions"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create shares table."""
    op.create_table(
        "shares",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("file_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("owner_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("token_prefix", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("recipient_email", sa.String(length=320), nullable=True),
        sa.Column("access_count", sa.Integer(), nullable=False),
        sa.Column("last_accessed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.ForeignKeyConstraint(["file_id"], ["files.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash", name="uq_shares_token_hash"),
    )
    op.create_index("ix_shares_file_id", "shares", ["file_id"], unique=False)
    op.create_index("ix_shares_owner_id", "shares", ["owner_id"], unique=False)
    op.create_index("ix_shares_token_hash", "shares", ["token_hash"], unique=True)
    op.create_index("ix_shares_expires_at", "shares", ["expires_at"], unique=False)
    op.create_index("ix_shares_recipient_email", "shares", ["recipient_email"], unique=False)
    op.create_index("ix_shares_status", "shares", ["status"], unique=False)
    op.create_index("ix_shares_owner_status", "shares", ["owner_id", "status"], unique=False)


def downgrade() -> None:
    """Drop shares table."""
    op.drop_index("ix_shares_owner_status", table_name="shares")
    op.drop_index("ix_shares_status", table_name="shares")
    op.drop_index("ix_shares_recipient_email", table_name="shares")
    op.drop_index("ix_shares_expires_at", table_name="shares")
    op.drop_index("ix_shares_token_hash", table_name="shares")
    op.drop_index("ix_shares_owner_id", table_name="shares")
    op.drop_index("ix_shares_file_id", table_name="shares")
    op.drop_table("shares")
