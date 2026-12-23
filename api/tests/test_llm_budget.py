import uuid
from datetime import timedelta

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from slate.db import llm_calls
from slate.db.models import LlmCall, User


def add_user(db: Session, anonymous: bool = False) -> uuid.UUID:
    user_id = uuid.uuid4()
    db.add(User(id=user_id, is_anonymous=anonymous))
    db.flush()
    return user_id


def age(db: Session, user_id: uuid.UUID, by: timedelta) -> None:
    db.execute(update(LlmCall).where(LlmCall.user_id == user_id).values(created_at=LlmCall.created_at - by))


def test_reserves_and_records_a_call(db: Session) -> None:
    user_id = add_user(db)
    assert llm_calls.reserve(db, user_id, anonymous=False) is True
    assert db.scalar(select(func.count()).select_from(LlmCall).where(LlmCall.user_id == user_id)) == 1


def test_guest_gets_three_a_day(db: Session) -> None:
    user_id = add_user(db, anonymous=True)
    assert [llm_calls.reserve(db, user_id, anonymous=True) for _ in range(4)] == [True, True, True, False]


def test_guest_day_rolls_over(db: Session) -> None:
    user_id = add_user(db, anonymous=True)
    for _ in range(3):
        llm_calls.reserve(db, user_id, anonymous=True)
    age(db, user_id, timedelta(hours=25))
    assert llm_calls.reserve(db, user_id, anonymous=True) is True


def test_account_gets_ten_an_hour(db: Session) -> None:
    user_id = add_user(db)
    results = [llm_calls.reserve(db, user_id, anonymous=False) for _ in range(11)]
    assert results.count(True) == 10 and results[-1] is False


def test_account_gets_thirty_a_day(db: Session) -> None:
    user_id = add_user(db)
    for _ in range(3):
        for _ in range(10):
            assert llm_calls.reserve(db, user_id, anonymous=False)
        age(db, user_id, timedelta(minutes=61))
    assert llm_calls.reserve(db, user_id, anonymous=False) is False


def test_a_refused_call_is_not_recorded(db: Session) -> None:
    user_id = add_user(db, anonymous=True)
    for _ in range(5):
        llm_calls.reserve(db, user_id, anonymous=True)
    assert db.scalar(select(func.count()).select_from(LlmCall).where(LlmCall.user_id == user_id)) == 3


def test_whole_app_limit(db: Session, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(llm_calls, "GLOBAL_PER_DAY", 2)
    others = [add_user(db) for _ in range(2)]
    for other in others:
        llm_calls.reserve(db, other, anonymous=False)
    assert llm_calls.reserve(db, add_user(db), anonymous=False) is False


def test_follow_ups_have_a_share_of_their_own(db: Session, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(llm_calls, "FOLLOW_UPS_PER_DAY", 11)
    user_id = add_user(db)
    follow_ups = [
        llm_calls.reserve(db, user_id, anonymous=False, purpose=llm_calls.FOLLOW_UP) for _ in range(12)
    ]
    assert follow_ups.count(True) == 11 and follow_ups[-1] is False
    assert llm_calls.reserve(db, user_id, anonymous=False) is True, "they use up nothing else"
