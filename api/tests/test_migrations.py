from collections.abc import Iterator

import pytest
from alembic import command
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError

from tests.conftest import alembic_config
from tests.listings import insert_listings, sample_listings


@pytest.fixture(autouse=True)
def reseed_samples(engine: Engine) -> Iterator[None]:
    # Some tests here run the migrations again, and 0010 deletes the sample fixtures other files use.
    yield
    insert_listings(engine, sample_listings())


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
        "welcomed_at": ("timestamp with time zone", "YES"),
        "name": ("text", "YES"),
        "born_on": ("date", "YES"),
        "gender": ("text", "YES"),
        "goal": ("text", "YES"),
        "smile": ("jsonb", "YES"),
    }


def test_whoever_was_here_before_the_welcome_is_not_welcomed_again(engine: Engine, migrated_url: str) -> None:
    config = alembic_config(migrated_url)
    command.downgrade(config, "0015_interview_follow_ups")
    with engine.begin() as connection:
        connection.execute(text("insert into users (id, is_anonymous) values (gen_random_uuid(), true)"))
    command.upgrade(config, "head")
    with engine.begin() as connection:
        connection.execute(text("insert into users (id, is_anonymous) values (gen_random_uuid(), true)"))
        welcomed = connection.execute(text("select welcomed_at is not null from users order by created_at"))
        assert list(welcomed.scalars()) == [True, False]
        connection.execute(text("delete from users"))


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
        "insight": ("jsonb", "YES"),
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
        "level": ("text", "NO"),
        "source_name": ("text", "NO"),
        "posted_at": ("timestamp with time zone", "YES"),
        "last_seen_at": ("timestamp with time zone", "NO"),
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


def test_0010_removes_sample_jobs(engine: Engine, migrated_url: str) -> None:
    # The test session seeds the old samples as fixtures; the migration step deletes them on real databases.
    script = ScriptDirectory.from_config(alembic_config(migrated_url))
    module = script.get_revision("0010_real_jobs").module
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            assert (
                connection.execute(text("select count(*) from jobs where source = 'sample'")).scalar_one() > 0
            )
            module.remove_samples(connection)
            assert (
                connection.execute(text("select count(*) from jobs where source = 'sample'")).scalar_one()
                == 0
            )
        finally:
            transaction.rollback()


def test_level_is_intern_or_entry(engine: Engine) -> None:
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(
            text(
                "insert into jobs (source, source_id, title, company, location, url, skills, observed, "
                "level) values ('t', 'x', 'T', 'C', 'Pune', 'https://e.com', '{}', 'present', 'senior')"
            )
        )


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
        "requirements": ("jsonb", "YES"),
    }


def test_speech_calls_keep_no_words_and_are_hidden(engine: Engine) -> None:
    assert table_columns(engine, "speech_calls") == {
        "id": ("uuid", "NO"),
        "user_id": ("uuid", "NO"),
        "characters": ("integer", "NO"),
        "created_at": ("timestamp with time zone", "NO"),
    }
    with engine.connect() as connection:
        hidden = text("select relrowsecurity from pg_class where relname = 'speech_calls'")
        assert connection.execute(hidden).scalar_one() is True


def test_upgrade_adds_link_checks_and_target_labels(engine: Engine) -> None:
    assert table_columns(engine, "link_checks") == {
        "id": ("uuid", "NO"),
        "user_id": ("uuid", "NO"),
        "created_at": ("timestamp with time zone", "NO"),
    }
    with engine.connect() as connection:
        checks = dict(
            connection.execute(
                text(
                    "select conname, pg_get_constraintdef(oid) from pg_constraint "
                    "where conname in ('targets_label_valid', 'llm_calls_purpose_valid')"
                )
            ).all()
        )
    assert "fetched_from_link" in checks["targets_label_valid"]
    assert "requirements_extract" in checks["llm_calls_purpose_valid"]


def test_upgrade_allows_rearranged_drafts_and_rewording_calls(engine: Engine) -> None:
    with engine.connect() as connection:
        checks = dict(
            connection.execute(
                text(
                    "select conname, pg_get_constraintdef(oid) from pg_constraint "
                    "where conname in ('drafts_mode_valid', 'llm_calls_purpose_valid')"
                )
            ).all()
        )
    assert "rearranged" in checks["drafts_mode_valid"]
    assert "draft_reword" in checks["llm_calls_purpose_valid"]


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


def test_upgrade_creates_drafts_and_approval_events(engine: Engine) -> None:
    assert table_columns(engine, "drafts") == {
        "id": ("uuid", "NO"),
        "user_id": ("uuid", "NO"),
        "parent_id": ("uuid", "YES"),
        "resume_id": ("uuid", "NO"),
        "job_id": ("uuid", "YES"),
        "target_id": ("uuid", "YES"),
        "mode": ("text", "NO"),
        "tailored_resume": ("text", "NO"),
        "cover_note": ("text", "NO"),
        "content_sha256": ("text", "NO"),
        "source_sha256": ("text", "NO"),
        "target_sha256": ("text", "NO"),
        "ai_generated": ("boolean", "NO"),
        "claims_checked": ("ARRAY", "NO"),
        "skill_gaps": ("ARRAY", "NO"),
        "violations": ("jsonb", "NO"),
        "created_at": ("timestamp with time zone", "NO"),
    }
    assert table_columns(engine, "approval_events") == {
        "id": ("bigint", "NO"),
        "draft_id": ("uuid", "NO"),
        "user_id": ("uuid", "NO"),
        "decision": ("text", "NO"),
        "content_sha256": ("text", "NO"),
        "created_at": ("timestamp with time zone", "NO"),
    }


INSERT_DRAFT = (
    "insert into drafts (id, user_id, resume_id, job_id, target_id, mode, tailored_resume, cover_note, "
    "content_sha256, source_sha256, target_sha256, ai_generated, claims_checked, skill_gaps, violations) "
    "select gen_random_uuid(), r.user_id, r.id, {job}, {target}, 'template', 'x', 'y', 'h', 'h', 'h', "
    "false, '{{}}', '{{}}', '[]' from resumes r"
)
INSERT_RESUME = (
    "insert into resumes (id, user_id, root_id, version, source_text, source_sha256, parsed, review_status) "
    "select r, id, r, 1, 'x', 'x', '{}', 'not_reviewed' from (select id, gen_random_uuid() as r from users) u"
)


def test_drafts_need_exactly_one_of_job_or_target(engine: Engine) -> None:
    for job, target in [("null", "null"), ("(select id from jobs limit 1)", "(select id from targets)")]:
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                connection.execute(
                    text("insert into users (id, is_anonymous) values (gen_random_uuid(), true)")
                )
                connection.execute(text(INSERT_RESUME))
                connection.execute(
                    text(
                        "insert into targets (id, user_id, root_id, version, title, organization, raw_text, "
                        "raw_sha256, label) select r, id, r, 1, 't', 'o', 'x', 'x', "
                        "'user_pasted_not_verified' from (select id, gen_random_uuid() as r from users) u"
                    )
                )
                with pytest.raises(IntegrityError, match="drafts_one_context"):
                    connection.execute(text(INSERT_DRAFT.format(job=job, target=target)))
            finally:
                transaction.rollback()


def test_drafts_and_events_hidden_from_other_roles(engine: Engine) -> None:
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.execute(text("create role rest_client_test"))
            connection.execute(text("grant select on drafts, approval_events to rest_client_test"))
            connection.execute(text("insert into users (id, is_anonymous) values (gen_random_uuid(), true)"))
            connection.execute(text(INSERT_RESUME))
            connection.execute(text(INSERT_DRAFT.format(job="(select id from jobs limit 1)", target="null")))
            connection.execute(
                text(
                    "insert into approval_events (draft_id, user_id, decision, content_sha256) "
                    "select id, user_id, 'approve', 'h' from drafts"
                )
            )
            assert connection.execute(text("select count(*) from approval_events")).scalar_one() == 1
            connection.execute(text("set local role rest_client_test"))
            assert connection.execute(text("select count(*) from drafts")).scalar_one() == 0
            assert connection.execute(text("select count(*) from approval_events")).scalar_one() == 0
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
    assert table_columns(engine, "drafts") == {}
    assert table_columns(engine, "approval_events") == {}
    assert table_columns(engine, "interview_sessions") == {}
    command.upgrade(config, "head")
    command.downgrade(config, "0006_drafts")
    assert table_columns(engine, "interview_sessions") == {}
    assert table_columns(engine, "interview_turns") == {}
    assert "id" in table_columns(engine, "drafts")
    command.upgrade(config, "head")
    command.downgrade(config, "0005_targets")
    assert table_columns(engine, "drafts") == {}
    assert table_columns(engine, "approval_events") == {}
    assert "id" in table_columns(engine, "targets")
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
        "plan": ("jsonb", "YES"),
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


def test_upgrade_creates_llm_calls(engine: Engine) -> None:
    columns = table_columns(engine, "llm_calls")
    assert set(columns) == {"id", "user_id", "purpose", "created_at"}


def test_llm_calls_hidden_from_other_roles(engine: Engine) -> None:
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.execute(text("create role rest_client_test"))
            connection.execute(text("grant select on llm_calls to rest_client_test"))
            connection.execute(
                text(
                    "insert into users (id, is_anonymous) "
                    "values ('00000000-0000-0000-0000-0000000000a1', false)"
                )
            )
            connection.execute(
                text(
                    "insert into llm_calls (id, user_id, purpose) values "
                    "(gen_random_uuid(), '00000000-0000-0000-0000-0000000000a1', 'resume_extract')"
                )
            )
            connection.execute(text("set local role rest_client_test"))
            assert connection.execute(text("select count(*) from llm_calls")).scalar_one() == 0
        finally:
            transaction.rollback()


def test_resume_skills_accept_model_quotes(engine: Engine) -> None:
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.execute(
                text(
                    "insert into users (id, is_anonymous) "
                    "values ('00000000-0000-0000-0000-0000000000a2', false)"
                )
            )
            connection.exec_driver_sql(INSERT_RESUME)
            inserted = connection.execute(
                text(
                    "insert into resume_skills (resume_id, skill, source, review_status, evidence_text) "
                    "select id, 'power bi', 'model_quote', 'not_reviewed', 'Power BI' from resumes limit 1"
                )
            )
            assert inserted.rowcount == 1
        finally:
            transaction.rollback()


def test_downgrade_drops_llm_calls(engine: Engine, migrated_url: str) -> None:
    config = alembic_config(migrated_url)
    command.downgrade(config, "0007_interview")
    try:
        assert table_columns(engine, "llm_calls") == {}
    finally:
        command.upgrade(config, "head")


def test_resumes_have_an_optional_insight(engine: Engine) -> None:
    assert table_columns(engine, "resumes")["insight"][0] == "jsonb"
