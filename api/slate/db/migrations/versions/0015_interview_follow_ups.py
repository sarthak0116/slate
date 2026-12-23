"""model calls that write the next interview question

llm_calls may record 'interview_follow_up', one call writing a question from the answer before it.

Revision ID: 0015_interview_follow_ups
Revises: 0014_speech_calls
Create Date: 2026-12-23
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0015_interview_follow_ups"
down_revision: str | None = "0014_speech_calls"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("llm_calls_purpose_valid", "llm_calls", type_="check")
    op.create_check_constraint(
        "llm_calls_purpose_valid",
        "llm_calls",
        "purpose in ('resume_extract', 'requirements_extract', 'draft_reword', 'interview_questions', "
        "'interview_follow_up')",
    )


def downgrade() -> None:
    op.execute("delete from llm_calls where purpose = 'interview_follow_up'")
    op.drop_constraint("llm_calls_purpose_valid", "llm_calls", type_="check")
    op.create_check_constraint(
        "llm_calls_purpose_valid",
        "llm_calls",
        "purpose in ('resume_extract', 'requirements_extract', 'draft_reword', 'interview_questions')",
    )
