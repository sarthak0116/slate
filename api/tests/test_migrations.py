import pytest
from alembic import command
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError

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


def test_upgrade_creates_interviews(engine: Engine) -> None:
    assert table_columns(engine, "interview_sessions") == {
        "id": ("uuid", "NO"),
        "user_id": ("uuid", "NO"),
        "role": ("text", "NO"),
        "role_key": ("text", "NO"),
        "mode": ("text", "NO"),
        "resume_id": ("uuid", "YES"),
        "coach_mode": ("text", "NO"),
        "carried_weak_areas": ("ARRAY", "NO"),
        "ended_at": ("timestamp with time zone", "YES"),
        "created_at": ("timestamp with time zone", "NO"),
    }
    assert table_columns(engine, "interview_turns") == {
        "id": ("uuid", "NO"),
        "session_id": ("uuid", "NO"),
        "position": ("integer", "NO"),
        "question": ("text", "NO"),
        "topic": ("text", "NO"),
        "is_follow_up": ("boolean", "NO"),
        "answer": ("text", "YES"),
        "score": ("integer", "YES"),
        "review": ("jsonb", "YES"),
        "delivery_metrics": ("jsonb", "YES"),
        "delivery": ("jsonb", "YES"),
        "created_at": ("timestamp with time zone", "NO"),
    }


INSERT_INTERVIEW = (
    "insert into users (id, is_anonymous) values ('00000000-0000-0000-0000-000000000001', false); "
    "insert into resumes (id, user_id, root_id, version, source_text, source_sha256, parsed, review_status) "
    "values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', "
    "'00000000-0000-0000-0000-000000000002', 1, 'x', 'x', '{}', 'not_reviewed'); "
    "insert into interview_sessions (id, user_id, role, role_key, mode, resume_id, coach_mode, "
    "carried_weak_areas) values ('00000000-0000-0000-0000-000000000003', "
    "'00000000-0000-0000-0000-000000000001', 'Data Analyst', 'data_analyst', 'text', "
    "'00000000-0000-0000-0000-000000000002', 'deterministic_fallback', '{}'); "
    "insert into interview_turns (id, session_id, position, question, topic, is_follow_up) values "
    "(gen_random_uuid(), '00000000-0000-0000-0000-000000000003', 0, 'Q?', 'sql', false)"
)


def test_interviews_hidden_from_other_roles(engine: Engine) -> None:
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.execute(text("create role rest_client_test"))
            connection.execute(
                text("grant select on interview_sessions, interview_turns to rest_client_test")
            )
            connection.exec_driver_sql(INSERT_INTERVIEW)
            connection.execute(text("set local role rest_client_test"))
            assert connection.execute(text("select count(*) from interview_sessions")).scalar_one() == 0
            assert connection.execute(text("select count(*) from interview_turns")).scalar_one() == 0
        finally:
            transaction.rollback()


def test_interview_turn_positions_are_unique(engine: Engine) -> None:
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.exec_driver_sql(INSERT_INTERVIEW)
            with pytest.raises(IntegrityError):
                connection.execute(
                    text(
                        "insert into interview_turns (id, session_id, position, question, topic, "
                        "is_follow_up) values (gen_random_uuid(), '00000000-0000-0000-0000-000000000003', "
                        "0, 'Q2?', 'sql', false)"
                    )
                )
        finally:
            transaction.rollback()


def test_deleting_a_resume_keeps_its_interviews(engine: Engine) -> None:
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.exec_driver_sql(INSERT_INTERVIEW)
            connection.execute(text("delete from resumes"))
            assert connection.execute(text("select resume_id from interview_sessions")).all() == [(None,)]
            connection.execute(text("delete from users"))
            assert connection.execute(text("select count(*) from interview_turns")).scalar_one() == 0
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
    assert table_columns(engine, "interview_sessions") == {}
    command.upgrade(config, "head")
    command.downgrade(config, "0004_jobs")
    assert table_columns(engine, "interview_sessions") == {}
    assert table_columns(engine, "interview_turns") == {}
    assert "id" in table_columns(engine, "jobs")
    command.upgrade(config, "head")
    command.downgrade(config, "0003_resumes")
    assert table_columns(engine, "jobs") == {}
    assert "id" in table_columns(engine, "resumes")
    command.upgrade(config, "head")
    assert "id" in users_columns(engine)
    assert "id" in table_columns(engine, "resumes")
