"""rearranged drafts and line rewording

drafts.mode may now be 'rearranged': the resume's own lines reordered for one job. llm_calls may
record 'draft_reword', one model call suggesting new wording for one line of a draft.

Revision ID: 0012_rearranged_drafts
Revises: 0011_target_requirements
Create Date: 2026-12-18
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0012_rearranged_drafts"
down_revision: str | None = "0011_target_requirements"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("drafts_mode_valid", "drafts", type_="check")
    op.create_check_constraint(
        "drafts_mode_valid", "drafts", "mode in ('template', 'source_preserving', 'ai', 'rearranged')"
    )
    op.drop_constraint("llm_calls_purpose_valid", "llm_calls", type_="check")
    op.create_check_constraint(
        "llm_calls_purpose_valid",
        "llm_calls",
        "purpose in ('resume_extract', 'requirements_extract', 'draft_reword')",
    )


def downgrade() -> None:
    op.execute("delete from llm_calls where purpose = 'draft_reword'")
    op.drop_constraint("llm_calls_purpose_valid", "llm_calls", type_="check")
    op.create_check_constraint(
        "llm_calls_purpose_valid", "llm_calls", "purpose in ('resume_extract', 'requirements_extract')"
    )
    # An edit keeps its parent's mode, so this removes whole rearranged lineages in one statement.
    op.execute("delete from drafts where mode = 'rearranged'")
    op.drop_constraint("drafts_mode_valid", "drafts", type_="check")
    op.create_check_constraint(
        "drafts_mode_valid", "drafts", "mode in ('template', 'source_preserving', 'ai')"
    )
