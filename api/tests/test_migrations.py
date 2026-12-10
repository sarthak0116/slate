from alembic import command
from sqlalchemy import Engine, text

from tests.conftest import alembic_config


def table_columns(engine: Engine, table: str) -> dict[str, tuple[str, str]]:
    with engine.connect() as connection:
        rows = connection.execute(
            text(
                "select column_name, data_type, is_nullable from information_schema.columns "
                "where table_schema = 'public' and table_name = :table"
            ),
            {"table": table},
        )
        return {name: (data_type, nullable) for name, data_type, nullable in rows}


def users_columns(engine: Engine) -> dict[str, tuple[str, str]]:
    return table_columns(engine, "users")


def test_upgrade_creates_users(engine: Engine) -> None:
    assert users_columns(engine) == {
        "id": ("uuid", "NO"),
        "email": ("text", "YES"),
        "is_anonymous": ("boolean", "NO"),
        "created_at": ("timestamp with time zone", "NO"),
        "last_seen_at": ("timestamp with time zone", "NO"),
    }


def test_users_hidden_from_other_roles(engine: Engine) -> None:
    # Supabase's REST API reaches public tables as the anon and authenticated roles.
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.execute(text("create role rest_client_test"))
            connection.execute(text("grant select, insert on users to rest_client_test"))
            connection.execute(text("insert into users (id, is_anonymous) values (gen_random_uuid(), true)"))
            connection.execute(text("set local role rest_client_test"))
            assert connection.execute(text("select count(*) from users")).scalar_one() == 0
        finally:
            transaction.rollback()


def test_upgrade_creates_resumes(engine: Engine) -> None:
    assert table_columns(engine, "resumes") == {
        "id": ("uuid", "NO"),
        "user_id": ("uuid", "NO"),
        "parent_id": ("uuid", "YES"),
        "root_id": ("uuid", "NO"),
        "version": ("integer", "NO"),
        "source_text": ("text", "NO"),
        "source_sha256": ("text", "NO"),
        "parsed": ("jsonb", "NO"),
        "review_status": ("text", "NO"),
        "created_at": ("timestamp with time zone", "NO"),
    }
    assert table_columns(engine, "resume_skills") == {
        "resume_id": ("uuid", "NO"),
        "skill": ("text", "NO"),
        "source": ("text", "NO"),
        "review_status": ("text", "NO"),
        "evidence_text": ("text", "NO"),
    }


def test_resumes_hidden_from_other_roles(engine: Engine) -> None:
    # Same as users: with RLS on and no policies, Supabase's REST roles see no rows.
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.execute(text("create role rest_client_test"))
            connection.execute(text("grant select on resumes, resume_skills to rest_client_test"))
            connection.execute(text("insert into users (id, is_anonymous) values (gen_random_uuid(), true)"))
            connection.execute(
                text(
                    "insert into resumes (id, user_id, root_id, version, source_text, source_sha256, "
                    "parsed, review_status) select r, id, r, 1, 'x', 'x', '{}', 'not_reviewed' "
                    "from (select id, gen_random_uuid() as r from users) u"
                )
            )
            connection.execute(
                text(
                    "insert into resume_skills (resume_id, skill, source, review_status, evidence_text) "
                    "select id, 'python', 'known_phrase', 'not_reviewed', 'python' from resumes"
                )
            )
            connection.execute(text("set local role rest_client_test"))
            assert connection.execute(text("select count(*) from resumes")).scalar_one() == 0
            assert connection.execute(text("select count(*) from resume_skills")).scalar_one() == 0
        finally:
            transaction.rollback()


def test_downgrade_then_upgrade(engine: Engine, migrated_url: str) -> None:
    config = alembic_config(migrated_url)
    command.downgrade(config, "base")
    assert users_columns(engine) == {}
    command.upgrade(config, "head")
    command.downgrade(config, "base")
    assert users_columns(engine) == {}
    assert table_columns(engine, "resumes") == {}
    command.upgrade(config, "head")
    assert "id" in users_columns(engine)
    assert "id" in table_columns(engine, "resumes")
