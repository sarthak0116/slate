from alembic import command
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, text

from slate.domain.jobs import load_sample_listings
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


def test_upgrade_creates_jobs(engine: Engine) -> None:
    assert table_columns(engine, "jobs") == {
        "id": ("uuid", "NO"),
        "source": ("text", "NO"),
        "source_id": ("text", "NO"),
        "title": ("text", "NO"),
        "company": ("text", "NO"),
        "location": ("text", "NO"),
        "deadline": ("text", "YES"),
        "url": ("text", "NO"),
        "skills": ("ARRAY", "NO"),
        "observed": ("text", "NO"),
        "updated_at": ("timestamp with time zone", "NO"),
    }


def sample_rows(engine: Engine) -> list[tuple[object, ...]]:
    with engine.connect() as connection:
        rows = connection.execute(
            text(
                "select source, source_id, title, company, location, deadline, url, skills, observed "
                "from jobs where source = 'sample' order by source_id"
            )
        )
        return [tuple(row) for row in rows]


def test_upgrade_seeds_sample_jobs(engine: Engine) -> None:
    assert sample_rows(engine) == [
        (j.source, j.source_id, j.title, j.company, j.location, j.deadline, j.url, list(j.skills), "present")
        for j in sorted(load_sample_listings(), key=lambda j: j.source_id)
    ]


def test_job_seed_is_idempotent(engine: Engine, migrated_url: str) -> None:
    script = ScriptDirectory.from_config(alembic_config(migrated_url))
    module = script.get_revision("0004_jobs").module
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.execute(
                text(
                    "update jobs set title = 'Renamed', observed = 'fetch_failed' "
                    "where source = 'sample' and source_id = 'job_001'"
                )
            )
            ids = connection.execute(text("select source_id, id from jobs order by source_id")).all()
            module.seed(connection)
            module.seed(connection)
            assert connection.execute(text("select source_id, id from jobs order by source_id")).all() == ids
            title, observed = connection.execute(
                text("select title, observed from jobs where source_id = 'job_001'")
            ).one()
            assert (title, observed) == ("Data Analyst", "present")
        finally:
            transaction.rollback()


def test_jobs_hidden_from_other_roles(engine: Engine) -> None:
    # Jobs are shared reference data, but only the API reads them; Supabase's REST roles see no rows.
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.execute(text("create role rest_client_test"))
            connection.execute(text("grant select on jobs to rest_client_test"))
            assert connection.execute(text("select count(*) from jobs")).scalar_one() > 0
            connection.execute(text("set local role rest_client_test"))
            assert connection.execute(text("select count(*) from jobs")).scalar_one() == 0
        finally:
            transaction.rollback()


def test_upgrade_creates_targets(engine: Engine) -> None:
    assert table_columns(engine, "targets") == {
        "id": ("uuid", "NO"),
        "user_id": ("uuid", "NO"),
        "parent_id": ("uuid", "YES"),
        "root_id": ("uuid", "NO"),
        "version": ("integer", "NO"),
        "title": ("text", "NO"),
        "organization": ("text", "NO"),
        "raw_text": ("text", "NO"),
        "raw_sha256": ("text", "NO"),
        "source_url": ("text", "YES"),
        "label": ("text", "NO"),
        "created_at": ("timestamp with time zone", "NO"),
    }


def test_targets_hidden_from_other_roles(engine: Engine) -> None:
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.execute(text("create role rest_client_test"))
            connection.execute(text("grant select on targets to rest_client_test"))
            connection.execute(text("insert into users (id, is_anonymous) values (gen_random_uuid(), true)"))
            connection.execute(
                text(
                    "insert into targets (id, user_id, root_id, version, title, organization, raw_text, "
                    "raw_sha256, label) select r, id, r, 1, 't', 'o', 'x', 'x', 'user_pasted_not_verified' "
                    "from (select id, gen_random_uuid() as r from users) u"
                )
            )
            assert connection.execute(text("select count(*) from targets")).scalar_one() == 1
            connection.execute(text("set local role rest_client_test"))
            assert connection.execute(text("select count(*) from targets")).scalar_one() == 0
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
    assert table_columns(engine, "jobs") == {}
    assert table_columns(engine, "targets") == {}
    command.upgrade(config, "head")
    command.downgrade(config, "0004_jobs")
    assert table_columns(engine, "targets") == {}
    assert "id" in table_columns(engine, "jobs")
    command.upgrade(config, "head")
    command.downgrade(config, "0003_resumes")
    assert table_columns(engine, "jobs") == {}
    assert "id" in table_columns(engine, "resumes")
    command.upgrade(config, "head")
    assert "id" in users_columns(engine)
    assert "id" in table_columns(engine, "resumes")
