import uuid

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from slate.db import interviews, resumes
from slate.db.models import InterviewTurn, User
from slate.domain import interview as domain
from slate.domain.resume import parse_text
from tests.domain.test_interview_session import GAPPY, SQL_GAP, VOICE
from tests.test_resume_repository import TEXT


def add_user(db: Session) -> uuid.UUID:
    user_id = uuid.uuid4()
    db.add(User(id=user_id, is_anonymous=False))
    db.flush()
    return user_id


def test_create_round_trips_the_session(db: Session) -> None:
    user_id = add_user(db)
    resume = resumes.create_root(db, user_id, TEXT, parse_text(TEXT))
    started = domain.start_session("Data Analyst", "text", ["sql"])
    stored = interviews.create(db, user_id, started, resume.id)
    assert stored.resume_id == resume.id
    assert stored.session == started
    db.expire_all()
    loaded = interviews.get(db, user_id, stored.id)
    assert loaded == stored


def test_record_answer_round_trips_reviews_and_delivery(db: Session) -> None:
    user_id = add_user(db)
    stored = interviews.create(db, user_id, domain.start_session("Data Analyst", "voice"), None)
    answered = domain.answer_question(stored.session, GAPPY, VOICE)
    answered = domain.answer_question(answered, SQL_GAP)
    first = domain.answer_question(stored.session, GAPPY, VOICE)
    interviews.record_answer(db, user_id, stored.id, first)
    after = interviews.record_answer(db, user_id, stored.id, answered)
    assert after.session == answered
    db.expire_all()
    loaded = interviews.get(db, user_id, stored.id)
    assert loaded is not None and loaded.session == answered
    rows = db.scalars(select(InterviewTurn).order_by(InterviewTurn.position)).all()
    assert [r.position for r in rows if r.session_id == stored.id] == [0, 1, 2]


def test_an_answered_turn_is_never_overwritten(db: Session) -> None:
    user_id = add_user(db)
    stored = interviews.create(db, user_id, domain.start_session("Data Analyst", "text"), None)
    interviews.record_answer(db, user_id, stored.id, domain.answer_question(stored.session, SQL_GAP))
    with pytest.raises(interviews.TurnNotPending):
        interviews.record_answer(db, user_id, stored.id, domain.answer_question(stored.session, "short"))
    loaded = interviews.get(db, user_id, stored.id)
    assert loaded is not None and loaded.session.turns[0].answer == SQL_GAP


def test_end_is_idempotent_and_feeds_memory(db: Session) -> None:
    user_id = add_user(db)
    first = interviews.create(db, user_id, domain.start_session("Data Analyst", "text"), None)
    interviews.record_answer(db, user_id, first.id, domain.answer_question(first.session, "short"))
    interviews.create(db, user_id, domain.start_session("Data Analyst", "text"), None)
    other_role = interviews.create(db, user_id, domain.start_session("HR", "text"), None)
    interviews.end(db, user_id, other_role.id)
    assert interviews.ended_for_role(db, user_id, "data_analyst") == []

    ended = interviews.end(db, user_id, first.id)
    assert ended is not None and ended.session.ended
    assert ended.ended_at is not None
    assert interviews.end(db, user_id, first.id) == ended
    [past] = interviews.ended_for_role(db, user_id, "data_analyst")
    assert past == ended.session
    assert domain.build_feedback(past).weak_areas == ("introduction",)


def test_list_items(db: Session) -> None:
    user_id = add_user(db)
    stored = interviews.create(db, user_id, domain.start_session("Data Analyst", "voice"), None)
    [item] = interviews.list_for_user(db, user_id)
    assert item == interviews.InterviewListItem(
        id=stored.id,
        role="Data Analyst",
        mode="voice",
        ended=False,
        created_at=stored.created_at,
        average_score=None,
    )
    answered = domain.answer_question(stored.session, "short")
    answered = domain.answer_question(answered, GAPPY)
    interviews.record_answer(db, user_id, stored.id, domain.answer_question(stored.session, "short"))
    interviews.record_answer(db, user_id, stored.id, answered)
    interviews.end(db, user_id, stored.id)
    [item] = interviews.list_for_user(db, user_id)
    assert item.ended
    assert item.average_score == domain.build_feedback(answered).average_score


def test_queries_are_scoped_to_the_owner(db: Session) -> None:
    owner, other = add_user(db), add_user(db)
    stored = interviews.create(db, owner, domain.start_session("Data Analyst", "text"), None)
    assert interviews.get(db, other, stored.id) is None
    assert interviews.get(db, owner, uuid.uuid4()) is None
    assert interviews.list_for_user(db, other) == []
    with pytest.raises(interviews.TurnNotPending):
        interviews.record_answer(db, other, stored.id, domain.answer_question(stored.session, SQL_GAP))
    assert interviews.end(db, other, stored.id) is None
    interviews.end(db, owner, stored.id)
    assert interviews.ended_for_role(db, other, "data_analyst") == []
    loaded = interviews.get(db, owner, stored.id)
    assert loaded is not None and loaded.session.turns[0].answer is None


def test_deleting_the_user_deletes_the_interviews(db: Session) -> None:
    user_id = add_user(db)
    stored = interviews.create(db, user_id, domain.start_session("Data Analyst", "text"), None)
    db.delete(db.get(User, user_id))
    db.flush()
    db.expire_all()
    assert db.scalars(select(InterviewTurn).where(InterviewTurn.session_id == stored.id)).all() == []
