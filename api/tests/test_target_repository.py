import uuid

from sqlalchemy.orm import Session

from slate.db import targets
from slate.db.models import Target
from slate.domain.targets import create_target, revise_target
from tests.test_resume_repository import add_user

RAW = "We want Python and SQL.\r\n  Trailing spaces stay.  "


def test_create_round_trips_the_exact_text(db: Session) -> None:
    user_id = add_user(db)
    target = create_target("Data Analyst", "ExampleCo", RAW, "https://example.com/jd")
    stored = targets.create(db, user_id, target)
    assert (stored.target, stored.version) == (target, 1)
    db.expire_all()
    loaded = targets.get(db, user_id, target.id)
    assert loaded is not None
    assert loaded.target == target
    assert loaded.target.raw_text == RAW
    assert loaded.created_at == stored.created_at
    row = db.get(Target, target.id)
    assert row is not None
    assert (row.raw_sha256, row.label) == (target.raw_sha256, "user_pasted_not_verified")


def test_revisions_take_the_next_version_of_the_lineage(db: Session) -> None:
    user_id = add_user(db)
    first = targets.create(db, user_id, create_target("Analyst", "ExampleCo", "Python"))
    second = targets.create(db, user_id, revise_target(first.target, "Analyst", "ExampleCo", "SQL"))
    # Revising an older version still appends to the end of the lineage.
    third = targets.create(db, user_id, revise_target(first.target, "Analyst", "ExampleCo", "Excel"))
    assert [second.version, third.version] == [2, 3]
    assert (third.target.parent_id, third.target.root_id) == (first.target.id, first.target.id)
    assert targets.newest_of(db, user_id, [first.target.id]) == {first.target.id: third}
    assert targets.lineage_ids(db, user_id, first.target.root_id) == {
        first.target.id,
        second.target.id,
        third.target.id,
    }


def test_list_is_newest_first_without_raw_text(db: Session) -> None:
    user_id = add_user(db)
    first = targets.create(db, user_id, create_target("Analyst", "ExampleCo", "Python"))
    second = targets.create(db, user_id, revise_target(first.target, "Analyst", "ExampleCo", "SQL"))
    items = targets.list_for_user(db, user_id)
    assert [i.id for i in items] == [second.target.id, first.target.id]
    assert not hasattr(items[0], "raw_text")
    assert (items[0].version, items[0].raw_sha256) == (2, second.target.raw_sha256)


def test_queries_are_scoped_to_the_owner(db: Session) -> None:
    owner, other = add_user(db), add_user(db)
    stored = targets.create(db, owner, create_target("Analyst", "ExampleCo", "Python"))
    assert targets.get(db, other, stored.target.id) is None
    assert targets.get(db, owner, uuid.uuid4()) is None
    assert targets.list_for_user(db, other) == []
    assert targets.lineage_ids(db, other, stored.target.root_id) == set()
