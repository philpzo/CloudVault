"""Add file star flags, soft-delete Trash timestamps, and precomputed preview key.

Revision ID: 0008_stars_trash_preview
Revises: 0007_auth_v2_sharing
Create Date: 2026-12-15 15:00:00+00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0008_stars_trash_preview"
down_revision: Union[str, Sequence[str], None] = "0007_auth_v2_sharing"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add is_starred, trashed_at, and preview_object_key columns on files."""
    with op.batch_alter_table("files") as batch_op:
        batch_op.add_column(
            sa.Column(
                "is_starred",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )
        batch_op.add_column(
            sa.Column("trashed_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.add_column(
            sa.Column("preview_object_key", sa.String(length=512), nullable=True)
        )
    op.create_index("ix_files_owner_starred", "files", ["owner_id", "is_starred"])
    op.create_index("ix_files_owner_trashed", "files", ["owner_id", "trashed_at"])


def downgrade() -> None:
    """Remove is_starred, trashed_at, and preview_object_key columns from files."""
    op.drop_index("ix_files_owner_trashed", table_name="files")
    op.drop_index("ix_files_owner_starred", table_name="files")
    with op.batch_alter_table("files") as batch_op:
        batch_op.drop_column("preview_object_key")
        batch_op.drop_column("trashed_at")
        batch_op.drop_column("is_starred")
