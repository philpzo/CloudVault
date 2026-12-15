"""Add Google OAuth identities, auth action tokens, folder shares, permissions, and per-recipient viewing sessions.

Revision ID: 0007_auth_v2_and_advanced_sharing
Revises: 0006_background_processing
Create Date: 2026-12-15 10:00:00+00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0007_auth_v2_and_advanced_sharing"
down_revision: Union[str, Sequence[str], None] = "0006_background_processing"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Apply Phase 1-3 schema upgrades compatibly for PostgreSQL and SQLite."""
    with op.batch_alter_table("users") as batch_op:
        batch_op.alter_column(
            "password_hash",
            existing_type=sa.String(length=255),
            nullable=True,
        )
        batch_op.add_column(
            sa.Column(
                "email_verified",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )
        batch_op.add_column(
            sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True)
        )

    op.create_table(
        "user_identities",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("provider", sa.String(length=32), nullable=False),
        sa.Column("provider_subject", sa.String(length=255), nullable=False),
        sa.Column("provider_email", sa.String(length=320), nullable=False),
        sa.Column(
            "email_verified",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "provider",
            "provider_subject",
            name="uq_user_identities_provider_subject",
        ),
    )
    op.create_index("ix_user_identities_user_id", "user_identities", ["user_id"])
    op.create_index("ix_user_identities_provider_email", "user_identities", ["provider_email"])
    op.create_index(
        "ix_user_identities_user_provider",
        "user_identities",
        ["user_id", "provider"],
    )

    op.create_table(
        "auth_action_tokens",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("purpose", sa.String(length=32), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("target_email", sa.String(length=320), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_auth_action_tokens_user_id", "auth_action_tokens", ["user_id"])
    op.create_index("ix_auth_action_tokens_purpose", "auth_action_tokens", ["purpose"])
    op.create_index(
        "ix_auth_action_tokens_token_hash",
        "auth_action_tokens",
        ["token_hash"],
        unique=True,
    )
    op.create_index("ix_auth_action_tokens_expires_at", "auth_action_tokens", ["expires_at"])
    op.create_index(
        "ix_auth_action_tokens_user_purpose",
        "auth_action_tokens",
        ["user_id", "purpose"],
    )

    op.create_table(
        "oauth_states",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("provider", sa.String(length=32), nullable=False),
        sa.Column("state_hash", sa.String(length=64), nullable=False),
        sa.Column("nonce", sa.String(length=128), nullable=False),
        sa.Column("code_verifier", sa.String(length=128), nullable=False),
        sa.Column("redirect_uri", sa.String(length=512), nullable=False),
        sa.Column("next_path", sa.String(length=512), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_oauth_states_state_hash", "oauth_states", ["state_hash"], unique=True)
    op.create_index("ix_oauth_states_expires_at", "oauth_states", ["expires_at"])

    with op.batch_alter_table("shares") as batch_op:
        batch_op.alter_column(
            "file_id",
            existing_type=sa.Uuid(as_uuid=True),
            nullable=True,
        )
        batch_op.add_column(
            sa.Column(
                "folder_id",
                sa.Uuid(as_uuid=True),
                sa.ForeignKey("folders.id", name="fk_shares_folder_id_folders", ondelete="CASCADE"),
                nullable=True,
            )
        )
        batch_op.add_column(
            sa.Column(
                "resource_type",
                sa.String(length=16),
                nullable=False,
                server_default="file",
            )
        )
        batch_op.add_column(
            sa.Column(
                "permission_mode",
                sa.String(length=32),
                nullable=False,
                server_default="view_and_download",
            )
        )
        batch_op.add_column(
            sa.Column("view_duration_minutes", sa.Integer(), nullable=True)
        )
        batch_op.add_column(
            sa.Column(
                "recipient_user_id",
                sa.Uuid(as_uuid=True),
                sa.ForeignKey("users.id", name="fk_shares_recipient_user_id_users", ondelete="SET NULL"),
                nullable=True,
            )
        )
        batch_op.add_column(
            sa.Column(
                "invitation_status",
                sa.String(length=32),
                nullable=False,
                server_default="active",
            )
        )

    op.create_index("ix_shares_folder_id", "shares", ["folder_id"])
    op.create_index("ix_shares_resource_type", "shares", ["resource_type"])
    op.create_index("ix_shares_recipient_user_id", "shares", ["recipient_user_id"])
    op.create_index("ix_shares_invitation_status", "shares", ["invitation_status"])
    op.create_index(
        "ix_shares_recipient_status",
        "shares",
        ["recipient_user_id", "invitation_status"],
    )

    op.create_table(
        "share_recipient_sessions",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "share_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("shares.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("recipient_key", sa.String(length=128), nullable=False),
        sa.Column(
            "recipient_user_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("recipient_email", sa.String(length=320), nullable=True),
        sa.Column("first_opened_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("view_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_accessed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "access_count",
            sa.Integer(),
            nullable=False,
            server_default="1",
        ),
        sa.UniqueConstraint(
            "share_id",
            "recipient_key",
            name="uq_share_recipient_sessions_share_recipient",
        ),
    )
    op.create_index(
        "ix_share_recipient_sessions_share_id",
        "share_recipient_sessions",
        ["share_id"],
    )
    op.create_index(
        "ix_share_recipient_sessions_recipient_user_id",
        "share_recipient_sessions",
        ["recipient_user_id"],
    )
    op.create_index(
        "ix_share_recipient_sessions_expires",
        "share_recipient_sessions",
        ["share_id", "view_expires_at"],
    )


def downgrade() -> None:
    """Revert Phase 1-3 schema upgrades cleanly."""
    op.drop_index("ix_share_recipient_sessions_expires", table_name="share_recipient_sessions")
    op.drop_index(
        "ix_share_recipient_sessions_recipient_user_id",
        table_name="share_recipient_sessions",
    )
    op.drop_index("ix_share_recipient_sessions_share_id", table_name="share_recipient_sessions")
    op.drop_table("share_recipient_sessions")

    op.drop_index("ix_shares_recipient_status", table_name="shares")
    op.drop_index("ix_shares_invitation_status", table_name="shares")
    op.drop_index("ix_shares_recipient_user_id", table_name="shares")
    op.drop_index("ix_shares_resource_type", table_name="shares")
    op.drop_index("ix_shares_folder_id", table_name="shares")
    with op.batch_alter_table("shares") as batch_op:
        batch_op.drop_column("invitation_status")
        batch_op.drop_column("recipient_user_id")
        batch_op.drop_column("view_duration_minutes")
        batch_op.drop_column("permission_mode")
        batch_op.drop_column("resource_type")
        batch_op.drop_column("folder_id")
        batch_op.alter_column(
            "file_id",
            existing_type=sa.Uuid(as_uuid=True),
            nullable=False,
        )

    op.drop_index("ix_oauth_states_expires_at", table_name="oauth_states")
    op.drop_index("ix_oauth_states_state_hash", table_name="oauth_states")
    op.drop_table("oauth_states")

    op.drop_index("ix_auth_action_tokens_user_purpose", table_name="auth_action_tokens")
    op.drop_index("ix_auth_action_tokens_expires_at", table_name="auth_action_tokens")
    op.drop_index("ix_auth_action_tokens_token_hash", table_name="auth_action_tokens")
    op.drop_index("ix_auth_action_tokens_purpose", table_name="auth_action_tokens")
    op.drop_index("ix_auth_action_tokens_user_id", table_name="auth_action_tokens")
    op.drop_table("auth_action_tokens")

    op.drop_index("ix_user_identities_user_provider", table_name="user_identities")
    op.drop_index("ix_user_identities_provider_email", table_name="user_identities")
    op.drop_index("ix_user_identities_user_id", table_name="user_identities")
    op.drop_table("user_identities")

    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("email_verified_at")
        batch_op.drop_column("email_verified")
        batch_op.alter_column(
            "password_hash",
            existing_type=sa.String(length=255),
            nullable=False,
        )
