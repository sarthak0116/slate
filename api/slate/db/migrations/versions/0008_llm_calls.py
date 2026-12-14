"""llm_calls, and model-quoted resume skills

llm_calls records each model call a user's request makes, so usage limits hold across
processes and restarts. It keeps no prompt or reply. resume_skills.source gains
'model_quote': a skill the model proposed and the server found quoted in the resume.
Row level security with no policies, like users (0002).

Revision ID: 0008_llm_calls
Revises: 0007_interview
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008_llm_calls"
down_revision: str | None = "0007_interview"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "llm_calls",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("purpose", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.CheckConstraint("purpose in ('resume_extract')", name="llm_calls_purpose_valid"),
    )
    op.create_index("llm_calls_user_id_created_at", "llm_calls", ["user_id", "created_at"])
    op.create_index("llm_calls_created_at", "llm_calls", ["created_at"])
    op.execute("alter table llm_calls enable row level security")
    op.drop_constraint("resume_skills_source_valid", "resume_skills", type_="check")
    op.create_check_constraint(
        "resume_skills_source_valid",
        "resume_skills",
        "source in ('known_phrase', 'skills_list', 'user_statement', 'model_quote')",
    )


def downgrade() -> None:
    # Model-quoted skills cannot satisfy the older constraint, so they go with it.
    op.execute("delete from resume_skills where source = 'model_quote'")
    op.drop_constraint("resume_skills_source_valid", "resume_skills", type_="check")
    op.create_check_constraint(
        "resume_skills_source_valid",
        "resume_skills",
        "source in ('known_phrase', 'skills_list', 'user_statement')",
    )
    op.drop_index("llm_calls_created_at", table_name="llm_calls")
    op.drop_index("llm_calls_user_id_created_at", table_name="llm_calls")
    op.drop_table("llm_calls")
