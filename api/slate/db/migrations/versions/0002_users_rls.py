"""users: row level security

Supabase's REST API reaches tables in the public schema as the anon and
authenticated roles. With RLS on and no policies, those roles see no rows.
The API connects as the table owner, which RLS does not restrict.

Revision ID: 0002_users_rls
Revises: 0001_users
Create Date: 2026-12-08
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0002_users_rls"
down_revision: str | None = "0001_users"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("alter table users enable row level security")


def downgrade() -> None:
    op.execute("alter table users disable row level security")
