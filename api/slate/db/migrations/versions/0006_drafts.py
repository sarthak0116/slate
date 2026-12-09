"""drafts and approval_events

A draft row is immutable: editing inserts a new draft whose parent_id is the edited one.
Each draft is built for exactly one context, a stored target version or a shared job
listing. It keeps the SHA-256 of the resume source and of the context text it was built
from, so later checks can tell when either changed.

Status is not stored. It is computed from approval_events, which are append-only. The
identity id gives events a strict insertion order, and created_at defaults to
clock_timestamp() so it follows that order across transactions.

Both tables get row level security with no policies, like users (0002).

Revision ID: 0006_drafts
Revises: 0005_targets
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0006_drafts"
down_revision: str | None = "0005_targets"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "drafts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("parent_id", sa.Uuid(), nullable=True),
        sa.Column("resume_id", sa.Uuid(), nullable=False),
        sa.Column("job_id", sa.Uuid(), nullable=True),
        sa.Column("target_id", sa.Uuid(), nullable=True),
        sa.Column("mode", sa.Text(), nullable=False),
        sa.Column("tailored_resume", sa.Text(), nullable=False),
        sa.Column("cover_note", sa.Text(), nullable=False),
        sa.Column("content_sha256", sa.Text(), nullable=False),
        sa.Column("source_sha256", sa.Text(), nullable=False),
        sa.Column("target_sha256", sa.Text(), nullable=False),
        sa.Column("ai_generated", sa.Boolean(), nullable=False),
        sa.Column("claims_checked", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("skill_gaps", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("violations", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["parent_id"], ["drafts.id"]),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"]),
        sa.ForeignKeyConstraint(["job_id"], ["jobs.id"]),
        sa.ForeignKeyConstraint(["target_id"], ["targets.id"]),
        sa.CheckConstraint("mode in ('template', 'source_preserving', 'ai')", name="drafts_mode_valid"),
        sa.CheckConstraint("num_nonnulls(job_id, target_id) = 1", name="drafts_one_context"),
    )
    op.create_index("drafts_user_id_created_at", "drafts", ["user_id", "created_at"])
    op.create_index("drafts_resume_id", "drafts", ["resume_id"])
    op.create_index("drafts_target_id", "drafts", ["target_id"])
    op.create_table(
        "approval_events",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("draft_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("decision", sa.Text(), nullable=False),
        sa.Column("content_sha256", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("clock_timestamp()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["draft_id"], ["drafts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.CheckConstraint(
            "decision in ('approve', 'reject', 'clear')", name="approval_events_decision_valid"
        ),
    )
    op.create_index("approval_events_draft_id", "approval_events", ["draft_id"])
    op.execute("alter table drafts enable row level security")
    op.execute("alter table approval_events enable row level security")


def downgrade() -> None:
    op.drop_index("approval_events_draft_id", table_name="approval_events")
    op.drop_table("approval_events")
    op.drop_index("drafts_target_id", table_name="drafts")
    op.drop_index("drafts_resume_id", table_name="drafts")
    op.drop_index("drafts_user_id_created_at", table_name="drafts")
    op.drop_table("drafts")
