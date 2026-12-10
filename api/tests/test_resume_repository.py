import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from slate.db import resumes
from slate.db.models import Resume, ResumeSkill, User
from slate.domain.resume import parse_text
from slate.domain.review import apply_skill_review

TEXT = "Asha Verma\n\nSkills: Python, SQL\nLearning Docker\n\nEducation\nB.Tech CSE, IIITM Gwalior, 2027\n"


def add_user(db: Session) -> uuid.UUID:
    user_id = uuid.uuid4()
    db.add(User(id=user_id, is_anonymous=False))
    db.flush()
    return user_id


def test_create_root_round_trips_parsed(db: Session) -> None:
    user_id = add_user(db)
    parsed = parse_text(TEXT)
    stored = resumes.create_root(db, user_id, TEXT, parsed)
    assert stored.root_id == stored.id
    assert stored.parent_id is None
    assert stored.version == 1
    db.expire_all()
    loaded = resumes.get(db, user_id, stored.id)
    assert loaded is not None
    assert loaded.parsed == parsed
    assert loaded.source_text == TEXT
    assert loaded.created_at == stored.created_at
    row = db.get(Resume, stored.id)
    assert row is not None
    assert row.source_sha256 == parsed.source_sha256
    assert row.review_status == "not_reviewed"
    skills = db.scalars(select(ResumeSkill).where(ResumeSkill.resume_id == stored.id)).all()
    assert sorted((s.skill, s.source, s.review_status) for s in skills) == [
        ("python", "known_phrase", "not_reviewed"),
        ("sql", "known_phrase", "not_reviewed"),
    ]


def test_queries_are_scoped_to_the_owner(db: Session) -> None:
    owner, other = add_user(db), add_user(db)
    stored = resumes.create_root(db, owner, TEXT, parse_text(TEXT))
    assert resumes.get(db, other, stored.id) is None
    assert resumes.get(db, owner, uuid.uuid4()) is None
    assert resumes.list_for_user(db, other) == []
    assert resumes.count_roots(db, other) == 0


def test_create_reviewed_adds_the_next_version(db: Session) -> None:
    user_id = add_user(db)
    first = resumes.create_root(db, user_id, TEXT, parse_text(TEXT))
    reviewed = apply_skill_review(first.parsed, ["python"], ["sql"], ["git"], True)
    second = resumes.create_reviewed(db, user_id, first, reviewed)
    third = resumes.create_reviewed(db, user_id, second, reviewed)
    assert (second.parent_id, second.root_id, second.version) == (first.id, first.id, 2)
    assert (third.parent_id, third.root_id, third.version) == (second.id, first.id, 3)
    assert second.source_text == TEXT
    db.expire_all()
    old = resumes.get(db, user_id, first.id)
    assert old is not None and old.parsed == first.parsed
    row = db.get(Resume, second.id)
    assert row is not None and row.review_status == "user_reviewed"
    assert resumes.count_roots(db, user_id) == 1


def test_list_items(db: Session) -> None:
    user_id = add_user(db)
    stored = resumes.create_root(db, user_id, TEXT, parse_text(TEXT))
    [item] = resumes.list_for_user(db, user_id)
    assert item == resumes.ResumeListItem(
        id=stored.id,
        parent_id=None,
        root_id=stored.id,
        version=1,
        created_at=stored.created_at,
        name="Asha Verma",
        skill_count=2,
    )


def test_deleting_the_user_deletes_the_lineage(db: Session) -> None:
    user_id = add_user(db)
    first = resumes.create_root(db, user_id, TEXT, parse_text(TEXT))
    resumes.create_reviewed(db, user_id, first, first.parsed)
    user = db.get(User, user_id)
    db.delete(user)
    db.flush()
    db.expire_all()
    assert db.scalars(select(Resume).where(Resume.user_id == user_id)).all() == []
