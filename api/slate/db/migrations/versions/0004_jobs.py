"""jobs, seeded with the curated sample listings

Jobs are shared reference data, not user-owned. Identity is (source, source_id).
The table still gets row level security with no policies, like users (0002), so
Supabase's REST roles cannot read it; the API connects as the table owner.

The seed upserts on (source, source_id), so running it again refreshes the sample
rows in place and keeps their ids. The rows are frozen here, copied from
slate/domain/data/sample_jobs.json on 2026-12-09, so this migration always seeds the
same data. A later change to the JSON needs a new migration.

Revision ID: 0004_jobs
Revises: 0003_resumes
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004_jobs"
down_revision: str | None = "0003_resumes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SAMPLE_JOBS: list[dict[str, object]] = [
    {
        "source": "sample",
        "source_id": "job_001",
        "title": "Data Analyst",
        "company": "ExampleCo",
        "location": "Indore",
        "deadline": "2027-02-28",
        "url": "https://example.com/jobs/001",
        "skills": ["python", "sql", "excel", "statistics"],
    },
    {
        "source": "sample",
        "source_id": "job_002",
        "title": "Backend Developer Intern",
        "company": "Lumen Labs",
        "location": "Remote",
        "deadline": "2027-03-05",
        "url": "https://example.com/jobs/002",
        "skills": ["python", "fastapi", "postgresql", "git"],
    },
    {
        "source": "sample",
        "source_id": "job_003",
        "title": "Frontend Developer",
        "company": "Pixelwork",
        "location": "Bhopal",
        "deadline": "2027-03-10",
        "url": "https://example.com/jobs/003",
        "skills": ["javascript", "react", "typescript", "css"],
    },
    {
        "source": "sample",
        "source_id": "job_004",
        "title": "Machine Learning Engineer",
        "company": "Northwind AI",
        "location": "Indore",
        "deadline": "2027-03-15",
        "url": "https://example.com/jobs/004",
        "skills": ["python", "pytorch", "statistics", "sql"],
    },
    {
        "source": "sample",
        "source_id": "job_005",
        "title": "Business Analyst",
        "company": "Ledgerly",
        "location": "Pune",
        "deadline": "2027-03-01",
        "url": "https://example.com/jobs/005",
        "skills": ["sql", "excel", "communication", "tableau"],
    },
]

_jobs = sa.table(
    "jobs",
    sa.column("source", sa.Text()),
    sa.column("source_id", sa.Text()),
    sa.column("title", sa.Text()),
    sa.column("company", sa.Text()),
    sa.column("location", sa.Text()),
    sa.column("deadline", sa.Text()),
    sa.column("url", sa.Text()),
    sa.column("skills", postgresql.ARRAY(sa.Text())),
    sa.column("observed", sa.Text()),
    sa.column("updated_at", sa.DateTime(timezone=True)),
)


def seed(connection: sa.Connection) -> None:
    rows = [{**row, "observed": "present"} for row in SAMPLE_JOBS]
    statement = postgresql.insert(_jobs).values(rows)
    excluded = statement.excluded
    statement = statement.on_conflict_do_update(
        index_elements=["source", "source_id"],
        set_={
            "title": excluded.title,
            "company": excluded.company,
            "location": excluded.location,
            "deadline": excluded.deadline,
            "url": excluded.url,
            "skills": excluded.skills,
            "observed": excluded.observed,
            "updated_at": sa.func.now(),
        },
    )
    connection.execute(statement)


def upgrade() -> None:
    op.create_table(
        "jobs",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("source_id", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("company", sa.Text(), nullable=False),
        sa.Column("location", sa.Text(), nullable=False),
        # Text, not date: a source may state a date, a date-time or something unparseable.
        sa.Column("deadline", sa.Text(), nullable=True),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("skills", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("observed", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("source", "source_id"),
        sa.CheckConstraint(
            "observed in ('present', 'missing_after_complete_refresh', 'fetch_failed', 'source_closed')",
            name="jobs_observed_valid",
        ),
    )
    op.execute("alter table jobs enable row level security")
    seed(op.get_bind())


def downgrade() -> None:
    op.drop_table("jobs")
