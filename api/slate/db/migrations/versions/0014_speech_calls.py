"""speech_calls for the daily share of the natural voice

One row for each time words are turned into sound for a person: how many characters, never the words.

Revision ID: 0014_speech_calls
Revises: 0013_interview_plan
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014_speech_calls"
down_revision: str | None = "0013_interview_plan"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "speech_calls",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("characters", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
    )
    op.create_index("speech_calls_user_id_created_at", "speech_calls", ["user_id", "created_at"])
    op.execute("alter table speech_calls enable row level security")


def downgrade() -> None:
    op.drop_index("speech_calls_user_id_created_at", table_name="speech_calls")
    op.drop_table("speech_calls")
