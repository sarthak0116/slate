"""resumes.insight: the model's summary and tips for a version

A JSON object {"summary": str | null, "tips": [str]} written once when the version is created,
or copied from the parent by a review. Null for versions read without the model.

Revision ID: 0009_resume_insight
Revises: 0008_llm_calls
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0009_resume_insight"
down_revision: str | None = "0008_llm_calls"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("resumes", sa.Column("insight", postgresql.JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("resumes", "insight")
