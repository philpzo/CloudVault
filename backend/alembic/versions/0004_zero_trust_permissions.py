"""Add resource_permissions table and security audit columns on activity_logs.

Revision ID: 0004_zero_trust_permissions
Revises: 0003_folders_and_hierarchy
Create Date: 2026-12-04 15:00:00+00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0004_zero_trust_permissions"
down_revision: Union[str, Sequence[str], None] = "0003_folders_and_hierarchy"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create resource_permissions table and enrich activity_logs for security auditing."""
    op.create_table(
        "resource_permissions",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("owner_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("grantee_user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("resource_type", sa.String(length=16), nullable=False),
        sa.Column("resource_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("action", sa.String(length=24), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["grantee_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_resource_permissions_owner_id", "resource_permissions", ["owner_id"], unique=False)
    op.create_index(
        "ix_resource_permissions_grantee_user_id",
        "resource_permissions",
        ["grantee_user_id"],
        unique=False,
    )
    op.create_index(
        "ix_resource_permissions_resource_id",
        "resource_permissions",
        ["resource_id"],
        unique=False,
    )
    op.create_index(
        "ix_resource_permissions_is_active",
        "resource_permissions",
        ["is_active"],
        unique=False,
    )
    op.create_index(
        "ix_resource_permissions_lookup",
        "resource_permissions",
        ["grantee_user_id", "resource_type", "resource_id", "action", "is_active"],
        unique=False,
    )

    with op.batch_alter_table("activity_logs") as batch_op:
        batch_op.add_column(
            sa.Column(
                "outcome",
                sa.String(length=24),
                nullable=False,
                server_default="success",
            )
        )
        batch_op.add_column(sa.Column("ip_address", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("request_id", sa.String(length=64), nullable=True))
        batch_op.create_index("ix_activity_logs_outcome", ["outcome"], unique=False)


def downgrade() -> None:
    """Drop security audit columns and resource_permissions table."""
    with op.batch_alter_table("activity_logs") as batch_op:
        batch_op.drop_index("ix_activity_logs_outcome")
        batch_op.drop_column("request_id")
        batch_op.drop_column("ip_address")
        batch_op.drop_column("outcome")

    op.drop_index("ix_resource_permissions_lookup", table_name="resource_permissions")
    op.drop_index("ix_resource_permissions_is_active", table_name="resource_permissions")
    op.drop_index("ix_resource_permissions_resource_id", table_name="resource_permissions")
    op.drop_index("ix_resource_permissions_grantee_user_id", table_name="resource_permissions")
    op.drop_index("ix_resource_permissions_owner_id", table_name="resource_permissions")
    op.drop_table("resource_permissions")
