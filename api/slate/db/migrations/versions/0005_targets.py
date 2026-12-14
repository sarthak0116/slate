"""targets

Each row is one immutable version of a user-pasted job description. A version's root_id
names the first version of its lineage, and version counts from 1 within that lineage, like
resumes (0003). The table gets row level security with no policies, like users (0002).

Revision ID: 0005_targets
Revises: 0004_jobs
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_targets"
down_revision: str | None = "0004_jobs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "targets",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("parent_id", sa.Uuid(), nullable=True),
        sa.Column("root_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("organization", sa.Text(), nullable=False),
        sa.Column("raw_text", sa.Text(), nullable=False),
        sa.Column("raw_sha256", sa.Text(), nullable=False),
        # Display only, never fetched.
        sa.Column("source_url", sa.Text(), nullable=True),
        sa.Column("label", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["parent_id"], ["targets.id"]),
        sa.ForeignKeyConstraint(["root_id"], ["targets.id"]),
        sa.UniqueConstraint("root_id", "version"),
        sa.CheckConstraint("version >= 1", name="targets_version_positive"),
        sa.CheckConstraint("label = 'user_pasted_not_verified'", name="targets_label_valid"),
    )
    op.create_index("targets_user_id_created_at", "targets", ["user_id", "created_at"])
    op.execute("alter table targets enable row level security")


def downgrade() -> None:
    op.drop_index("targets_user_id_created_at", table_name="targets")
    op.drop_table("targets")
