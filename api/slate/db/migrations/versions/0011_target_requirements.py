"""targets from job links: requirements, a second label, and link_checks for rate limits

targets.requirements holds the posting's minimum and preferred requirements, read once when the
version is created (by the model or by rules). A target read from a job link is labelled
fetched_from_link. link_checks records each link a user asks Slate to read, so the hourly limit holds
across processes. llm_calls may now record requirement extraction.

Revision ID: 0011_target_requirements
Revises: 0010_real_jobs
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0011_target_requirements"
down_revision: str | None = "0010_real_jobs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("targets", sa.Column("requirements", postgresql.JSONB(), nullable=True))
    op.drop_constraint("targets_label_valid", "targets", type_="check")
    op.create_check_constraint(
        "targets_label_valid", "targets", "label in ('user_pasted_not_verified', 'fetched_from_link')"
    )
    op.create_table(
        "link_checks",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
    )
    op.create_index("link_checks_user_id_created_at", "link_checks", ["user_id", "created_at"])
    op.execute("alter table link_checks enable row level security")
    op.drop_constraint("llm_calls_purpose_valid", "llm_calls", type_="check")
    op.create_check_constraint(
        "llm_calls_purpose_valid", "llm_calls", "purpose in ('resume_extract', 'requirements_extract')"
    )


def downgrade() -> None:
    op.execute("delete from llm_calls where purpose = 'requirements_extract'")
    op.drop_constraint("llm_calls_purpose_valid", "llm_calls", type_="check")
    op.create_check_constraint("llm_calls_purpose_valid", "llm_calls", "purpose in ('resume_extract')")
    op.drop_index("link_checks_user_id_created_at", table_name="link_checks")
    op.drop_table("link_checks")
    # Link-read targets cannot satisfy the older constraint; drafts made from them go first.
    op.execute(
        "delete from drafts where target_id in (select id from targets where label = 'fetched_from_link')"
    )
    op.execute("delete from targets where label = 'fetched_from_link'")
    op.drop_constraint("targets_label_valid", "targets", type_="check")
    op.create_check_constraint("targets_label_valid", "targets", "label = 'user_pasted_not_verified'")
    op.drop_column("targets", "requirements")
