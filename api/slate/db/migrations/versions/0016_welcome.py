"""what a new person tells Slate when it welcomes them

The answers are columns on users, so they go when the person does. Everyone who was here before counts as
welcomed.

Revision ID: 0016_welcome
Revises: 0015_interview_follow_ups
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0016_welcome"
down_revision: str | None = "0015_interview_follow_ups"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("welcomed_at", sa.DateTime(timezone=True)))
    op.add_column("users", sa.Column("name", sa.Text()))
    op.add_column("users", sa.Column("born_on", sa.Date()))
    op.add_column("users", sa.Column("gender", sa.Text()))
    op.add_column("users", sa.Column("goal", sa.Text()))
    op.add_column("users", sa.Column("smile", JSONB()))
    op.create_check_constraint(
        "users_gender_valid", "users", "gender in ('woman', 'man', 'non_binary', 'private')"
    )
    op.create_check_constraint("users_goal_valid", "users", "goal in ('intern', 'entry', 'any')")
    op.execute("update users set welcomed_at = now()")


def downgrade() -> None:
    op.drop_constraint("users_goal_valid", "users", type_="check")
    op.drop_constraint("users_gender_valid", "users", type_="check")
    for column in ("smile", "goal", "gender", "born_on", "name", "welcomed_at"):
        op.drop_column("users", column)
