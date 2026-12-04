"""Create folders table and add folder_id and category to files.

Revision ID: 0003_folders_and_hierarchy
Revises: 0002_files_and_activities
Create Date: 2026-12-04 14:30:00+00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0003_folders_and_hierarchy"
down_revision: Union[str, Sequence[str], None] = "0002_files_and_activities"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create folders table and add folder_id + category columns on files."""
    op.create_table(
        "folders",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("owner_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("parent_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["parent_id"], ["folders.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_folders_owner_id", "folders", ["owner_id"], unique=False)
    op.create_index("ix_folders_parent_id", "folders", ["parent_id"], unique=False)
    op.create_index("ix_folders_owner_parent", "folders", ["owner_id", "parent_id"], unique=False)

    with op.batch_alter_table("files") as batch_op:
        batch_op.add_column(sa.Column("folder_id", sa.Uuid(as_uuid=True), nullable=True))
        batch_op.add_column(
            sa.Column(
                "category",
                sa.String(length=32),
                nullable=False,
                server_default="documents",
            )
        )
        batch_op.create_foreign_key(
            "fk_files_folder_id_folders",
            "folders",
            ["folder_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        batch_op.create_index("ix_files_folder_id", ["folder_id"], unique=False)
        batch_op.create_index("ix_files_category", ["category"], unique=False)
        batch_op.create_index(
            "ix_files_owner_folder_status",
            ["owner_id", "folder_id", "status"],
            unique=False,
        )


def downgrade() -> None:
    """Remove folder references from files and drop folders table."""
    with op.batch_alter_table("files") as batch_op:
        batch_op.drop_index("ix_files_owner_folder_status")
        batch_op.drop_index("ix_files_category")
        batch_op.drop_index("ix_files_folder_id")
        batch_op.drop_constraint("fk_files_folder_id_folders", type_="foreignkey")
        batch_op.drop_column("category")
        batch_op.drop_column("folder_id")

    op.drop_index("ix_folders_owner_parent", table_name="folders")
    op.drop_index("ix_folders_parent_id", table_name="folders")
    op.drop_index("ix_folders_owner_id", table_name="folders")
    op.drop_table("folders")
