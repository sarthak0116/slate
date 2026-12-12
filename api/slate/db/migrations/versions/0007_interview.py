"""interview_sessions and interview_turns

One session row per mock interview and one turn row per question. A turn's
position counts from 0 within its session, and the last turn of an open session
is the pending question. carried_weak_areas keeps the weak areas the session
started with, so its feedback does not drift as later sessions end. Deleting a
resume keeps its interviews; deleting the user removes them. Both tables get row
level security with no policies, like users (0002).

Revision ID: 0007_interview
Revises: 0006_drafts
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007_interview"
down_revision: str | None = "0006_drafts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "interview_sessions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.Text(), nullable=False),
        sa.Column("role_key", sa.Text(), nullable=False),
        sa.Column("mode", sa.Text(), nullable=False),
        sa.Column("resume_id", sa.Uuid(), nullable=True),
        sa.Column("coach_mode", sa.Text(), nullable=False),
        sa.Column("carried_weak_areas", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"], ondelete="SET NULL"),
        sa.CheckConstraint("mode in ('text', 'voice')", name="interview_sessions_mode_valid"),
        sa.CheckConstraint(
            "coach_mode in ('llm', 'mixed', 'deterministic_fallback')",
            name="interview_sessions_coach_mode_valid",
        ),
    )
    op.create_index(
        "interview_sessions_user_id_role_key_created_at",
        "interview_sessions",
        ["user_id", "role_key", "created_at"],
    )
    op.create_table(
        "interview_turns",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("topic", sa.Text(), nullable=False),
        sa.Column("is_follow_up", sa.Boolean(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=True),
        sa.Column("score", sa.Integer(), nullable=True),
        sa.Column("review", postgresql.JSONB(), nullable=True),
        sa.Column("delivery_metrics", postgresql.JSONB(), nullable=True),
        sa.Column("delivery", postgresql.JSONB(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["session_id"], ["interview_sessions.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("session_id", "position"),
        sa.CheckConstraint("position >= 0", name="interview_turns_position_valid"),
        sa.CheckConstraint("score between 1 and 5", name="interview_turns_score_valid"),
        # An answered turn has its score and review; a pending one has neither.
        sa.CheckConstraint(
            "(answer is null) = (score is null) and (answer is null) = (review is null)",
            name="interview_turns_answer_complete",
        ),
        sa.CheckConstraint(
            "(delivery_metrics is null) = (delivery is null) and (answer is not null or delivery is null)",
            name="interview_turns_delivery_complete",
        ),
    )
    op.execute("alter table interview_sessions enable row level security")
    op.execute("alter table interview_turns enable row level security")


def downgrade() -> None:
    op.drop_table("interview_turns")
    op.drop_index("interview_sessions_user_id_role_key_created_at", table_name="interview_sessions")
    op.drop_table("interview_sessions")
