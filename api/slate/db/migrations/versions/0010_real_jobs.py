"""jobs from real sources: level, source name and seen dates; the sample listings go

Listings now come from the refresh job (slate.feeds): Adzuna and public company career boards.
Only intern and entry levels are stored. The five sample rows seeded by 0004 are deleted, with any
draft made from them (those exist only on development databases).

Revision ID: 0010_real_jobs
Revises: 0009_resume_insight
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0010_real_jobs"
down_revision: str | None = "0009_resume_insight"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def remove_samples(connection: sa.Connection) -> None:
    connection.execute(
        sa.text("delete from drafts where job_id in (select id from jobs where source = 'sample')")
    )
    connection.execute(sa.text("delete from jobs where source = 'sample'"))


def upgrade() -> None:
    op.add_column("jobs", sa.Column("level", sa.Text(), server_default="entry", nullable=False))
    op.add_column("jobs", sa.Column("source_name", sa.Text(), server_default="", nullable=False))
    op.add_column("jobs", sa.Column("posted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "jobs",
        sa.Column(
            "last_seen_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
    )
    op.create_check_constraint("jobs_level_valid", "jobs", "level in ('intern', 'entry')")
    remove_samples(op.get_bind())


def downgrade() -> None:
    op.drop_constraint("jobs_level_valid", "jobs", type_="check")
    for column in ("last_seen_at", "posted_at", "source_name", "level"):
        op.drop_column("jobs", column)
