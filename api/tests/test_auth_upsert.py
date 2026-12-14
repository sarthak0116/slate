import uuid

from slate.api.auth import RECENT_USERS_MAX, RECENT_USERS_SECONDS, Principal, RecentUsers
from slate.db.engine import make_engine

ID = uuid.UUID(int=1)


def test_first_call_upserts() -> None:
    assert RecentUsers().seen(Principal(ID, None, True), 0.0) is False


def test_skips_within_window() -> None:
    recent = RecentUsers()
    recent.record(Principal(ID, None, True), 0.0)
    assert recent.seen(Principal(ID, None, True), RECENT_USERS_SECONDS - 1) is True


def test_upsert_again_after_window() -> None:
    recent = RecentUsers()
    recent.record(Principal(ID, None, True), 0.0)
    assert recent.seen(Principal(ID, None, True), RECENT_USERS_SECONDS + 1) is False


def test_upsert_again_when_email_changes() -> None:
    recent = RecentUsers()
    recent.record(Principal(ID, None, True), 0.0)
    assert recent.seen(Principal(ID, "a@example.com", True), 1.0) is False


def test_upsert_again_when_anonymity_changes() -> None:
    recent = RecentUsers()
    recent.record(Principal(ID, "a@example.com", True), 0.0)
    assert recent.seen(Principal(ID, "a@example.com", False), 1.0) is False


def test_bounded() -> None:
    recent = RecentUsers()
    for n in range(RECENT_USERS_MAX + 5):
        recent.record(Principal(uuid.UUID(int=n), None, True), 0.0)
    assert len(recent) <= RECENT_USERS_MAX


def test_make_engine_recycles_without_preping() -> None:
    engine = make_engine("postgresql+psycopg://user@localhost/slate")
    assert engine.pool._recycle == 300
    assert engine.pool._pre_ping is False
