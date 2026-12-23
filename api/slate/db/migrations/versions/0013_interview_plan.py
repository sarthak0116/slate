"""interview questions made for one job

interview_sessions.plan holds the questions made for the job and the resume when the interview started:
their text, topic, harder follow-ups and what each rests on. Null for interviews without any, and for
those started before. llm_calls may record 'interview_questions', one model call writing them.

Revision ID: 0013_interview_plan
Revises: 0012_rearranged_drafts
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0013_interview_plan"
down_revision: str | None = "0012_rearranged_drafts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("interview_sessions", sa.Column("plan", postgresql.JSONB(), nullable=True))
    op.drop_constraint("llm_calls_purpose_valid", "llm_calls", type_="check")
    op.create_check_constraint(
        "llm_calls_purpose_valid",
        "llm_calls",
        "purpose in ('resume_extract', 'requirements_extract', 'draft_reword', 'interview_questions')",
    )


def downgrade() -> None:
    op.execute("delete from llm_calls where purpose = 'interview_questions'")
    op.drop_constraint("llm_calls_purpose_valid", "llm_calls", type_="check")
    op.create_check_constraint(
        "llm_calls_purpose_valid",
        "llm_calls",
        "purpose in ('resume_extract', 'requirements_extract', 'draft_reword')",
    )
    op.drop_column("interview_sessions", "plan")
