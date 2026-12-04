"""Add background processing, thumbnail, and malware scan status columns to files.

Revision ID: 0006_background_processing
Revises: 0005_file_shares
Create Date: 2026-12-04 18:00:00+00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0006_background_processing"
down_revision: Union[str, Sequence[str], None] = "0005_file_shares"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add Module 8 background processing and scan status columns to files."""
    op.add_column(
        "files",
        sa.Column(
            "processing_status",
            sa.String(length=32),
            nullable=False,
            server_default="queued",
        ),
    )
    op.add_column(
        "files",
        sa.Column(
            "scan_status",
            sa.String(length=32),
            nullable=False,
            server_default="pending",
        ),
    )
    op.add_column(
        "files",
        sa.Column("processing_error", sa.String(length=500), nullable=True),
    )
    op.add_column(
        "files",
        sa.Column(
            "processing_attempts",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )
    op.add_column(
        "files",
        sa.Column("last_task_id", sa.String(length=128), nullable=True),
    )
    op.add_column(
        "files",
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "files",
        sa.Column("scanned_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "files",
        sa.Column("thumbnail_object_key", sa.String(length=512), nullable=True),
    )
    op.add_column(
        "files",
        sa.Column("image_width", sa.Integer(), nullable=True),
    )
    op.add_column(
        "files",
        sa.Column("image_height", sa.Integer(), nullable=True),
    )
    op.add_column(
        "files",
        sa.Column("sha256_checksum", sa.String(length=64), nullable=True),
    )
    op.create_index(
        "ix_files_processing_status", "files", ["processing_status"], unique=False
    )
    op.create_index("ix_files_scan_status", "files", ["scan_status"], unique=False)


def downgrade() -> None:
    """Remove Module 8 background processing and scan status columns."""
    op.drop_index("ix_files_scan_status", table_name="files")
    op.drop_index("ix_files_processing_status", table_name="files")
    op.drop_column("files", "sha256_checksum")
    op.drop_column("files", "image_height")
    op.drop_column("files", "image_width")
    op.drop_column("files", "thumbnail_object_key")
    op.drop_column("files", "scanned_at")
    op.drop_column("files", "processed_at")
    op.drop_column("files", "last_task_id")
    op.drop_column("files", "processing_attempts")
    op.drop_column("files", "processing_error")
    op.drop_column("files", "scan_status")
    op.drop_column("files", "processing_status")
