"""resumes and resume_skills

Each row is one immutable resume version. A version's root_id names the first
version of its lineage, and version counts from 1 within that lineage. Both
tables get row level security with no policies, like users (0002).

Revision ID: 0003_resumes
Revises: 0002_users_rls
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003_resumes"
down_revision: str | None = "0002_users_rls"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "resumes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("parent_id", sa.Uuid(), nullable=True),
        sa.Column("root_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("source_text", sa.Text(), nullable=False),
        sa.Column("source_sha256", sa.Text(), nullable=False),
        sa.Column("parsed", postgresql.JSONB(), nullable=False),
        sa.Column("review_status", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["parent_id"], ["resumes.id"]),
        sa.ForeignKeyConstraint(["root_id"], ["resumes.id"]),
        sa.UniqueConstraint("root_id", "version"),
        sa.CheckConstraint("version >= 1", name="resumes_version_positive"),
        sa.CheckConstraint(
            "review_status in ('not_reviewed', 'user_reviewed')", name="resumes_review_status_valid"
        ),
    )
    op.create_index("resumes_user_id_created_at", "resumes", ["user_id", "created_at"])
    op.create_table(
        "resume_skills",
        sa.Column("resume_id", sa.Uuid(), nullable=False),
        sa.Column("skill", sa.Text(), nullable=False),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("review_status", sa.Text(), nullable=False),
        sa.Column("evidence_text", sa.Text(), nullable=False),
        sa.PrimaryKeyConstraint("resume_id", "skill"),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"], ondelete="CASCADE"),
        sa.CheckConstraint(
            "source in ('known_phrase', 'skills_list', 'user_statement')", name="resume_skills_source_valid"
        ),
        sa.CheckConstraint(
            "review_status in ('not_reviewed', 'user_confirmed', 'self_reported')",
            name="resume_skills_review_status_valid",
        ),
    )
    op.execute("alter table resumes enable row level security")
    op.execute("alter table resume_skills enable row level security")


def downgrade() -> None:
    op.drop_table("resume_skills")
    op.drop_index("resumes_user_id_created_at", table_name="resumes")
    op.drop_table("resumes")
