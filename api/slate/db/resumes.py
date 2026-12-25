"""Resume versions. Every query takes the owner's id and filters by it."""

import uuid
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import Exists, func, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.orm import Session, aliased

from slate.db.models import Resume, ResumeSkill, User
from slate.domain.resume import Education, Experience, ParsedResume, SectionPreview
from slate.domain.skills import SkillEvidence, UncertainSkill


@dataclass(frozen=True)
class StoredResume:
    id: uuid.UUID
    parent_id: uuid.UUID | None
    root_id: uuid.UUID
    version: int
    created_at: datetime
    source_text: str
    parsed: ParsedResume
    # The model's {"summary", "tips"} for this version; None when it was read without the model.
    insight: dict[str, Any] | None = None


@dataclass(frozen=True)
class ResumeListItem:
    id: uuid.UUID
    parent_id: uuid.UUID | None
    root_id: uuid.UUID
    version: int
    created_at: datetime
    name: str | None
    skill_count: int


def lock_user(session: Session, user_id: uuid.UUID) -> None:
    """Serialize this user's writes until the transaction ends, so limits and version numbers hold."""
    session.execute(select(User.id).where(User.id == user_id).with_for_update())


def count_roots(session: Session, user_id: uuid.UUID) -> int:
    statement = select(func.count()).where(Resume.user_id == user_id, Resume.parent_id.is_(None))
    return session.execute(statement).scalar_one()


def create_root(
    session: Session,
    user_id: uuid.UUID,
    source_text: str,
    parsed: ParsedResume,
    insight: dict[str, Any] | None = None,
) -> StoredResume:
    resume_id = uuid.uuid4()
    return _insert(
        session, user_id, resume_id, None, resume_id, 1, source_text, parsed, "not_reviewed", insight
    )


def create_reviewed(
    session: Session, user_id: uuid.UUID, parent: StoredResume, parsed: ParsedResume
) -> StoredResume:
    """The next version of the parent's lineage. Call lock_user first in the same transaction."""
    latest = select(func.max(Resume.version)).where(
        Resume.user_id == user_id, Resume.root_id == parent.root_id
    )
    version = session.execute(latest).scalar_one() + 1
    return _insert(
        session,
        user_id,
        uuid.uuid4(),
        parent.id,
        parent.root_id,
        version,
        parent.source_text,
        parsed,
        "user_reviewed",
        parent.insight,  # the same source text, so the same summary and tips
    )


def get(session: Session, user_id: uuid.UUID, resume_id: uuid.UUID) -> StoredResume | None:
    row = session.scalars(select(Resume).where(Resume.id == resume_id, Resume.user_id == user_id)).first()
    return None if row is None else _stored(row)


def has_newer(user_id: uuid.UUID, resume_id: uuid.UUID) -> Exists:
    """Whether the lineage has a version after this one, as a condition to select."""
    given = aliased(Resume)
    return (
        select(Resume.id)
        .join(given, (Resume.root_id == given.root_id) & (Resume.user_id == given.user_id))
        .where(given.id == resume_id, given.user_id == user_id, Resume.version > given.version)
        .exists()
    )


def newest_of(
    session: Session, user_id: uuid.UUID, resume_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, StoredResume]:
    """For each version, the newest version of its lineage, in one query."""
    given = aliased(Resume)
    statement = (
        select(given.id, Resume)
        .join(Resume, (Resume.root_id == given.root_id) & (Resume.user_id == given.user_id))
        .where(given.id.in_(list(resume_ids)), given.user_id == user_id)
        .order_by(given.id, Resume.version.desc())
        .ext(distinct_on(given.id))
    )
    return {resume_id: _stored(row) for resume_id, row in session.execute(statement)}


def lineage_ids(session: Session, user_id: uuid.UUID, root_id: uuid.UUID) -> set[uuid.UUID]:
    statement = select(Resume.id).where(Resume.user_id == user_id, Resume.root_id == root_id)
    return set(session.scalars(statement))


def list_for_user(session: Session, user_id: uuid.UUID) -> list[ResumeListItem]:
    skill_count = (
        select(func.count()).where(ResumeSkill.resume_id == Resume.id).correlate(Resume).scalar_subquery()
    )
    statement = (
        select(
            Resume.id,
            Resume.parent_id,
            Resume.root_id,
            Resume.version,
            Resume.created_at,
            Resume.parsed["name"].astext,
            skill_count,
        )
        .where(Resume.user_id == user_id)
        .order_by(Resume.created_at.desc(), Resume.version.desc())
    )
    return [ResumeListItem(*row) for row in session.execute(statement)]


def _insert(
    session: Session,
    user_id: uuid.UUID,
    resume_id: uuid.UUID,
    parent_id: uuid.UUID | None,
    root_id: uuid.UUID,
    version: int,
    source_text: str,
    parsed: ParsedResume,
    review_status: str,
    insight: dict[str, Any] | None = None,
) -> StoredResume:
    row = Resume(
        id=resume_id,
        user_id=user_id,
        parent_id=parent_id,
        root_id=root_id,
        version=version,
        source_text=source_text,
        source_sha256=parsed.source_sha256,
        parsed=asdict(parsed),
        review_status=review_status,
        insight=insight,
    )
    session.add(row)
    session.flush()
    session.add_all(
        ResumeSkill(
            resume_id=resume_id,
            skill=e.skill,
            source=e.source,
            review_status=e.review_status,
            evidence_text=e.evidence,
        )
        for e in parsed.skills
    )
    session.flush()
    return _stored(row)


def _stored(row: Resume) -> StoredResume:
    return StoredResume(
        id=row.id,
        parent_id=row.parent_id,
        root_id=row.root_id,
        version=row.version,
        created_at=row.created_at,
        source_text=row.source_text,
        parsed=_parsed(row.parsed),
        insight=row.insight,
    )


def _parsed(data: dict[str, Any]) -> ParsedResume:
    def preview(p: dict[str, Any]) -> SectionPreview:
        return SectionPreview(p["status"], tuple(p["source_lines"]))

    return ParsedResume(
        name=data["name"],
        skills=tuple(SkillEvidence(**e) for e in data["skills"]),
        uncertain_skills=tuple(UncertainSkill(**u) for u in data["uncertain_skills"]),
        education=tuple(Education(**e) for e in data["education"]),
        experience=tuple(Experience(**e) for e in data["experience"]),
        education_preview=preview(data["education_preview"]),
        experience_preview=preview(data["experience_preview"]),
        source_sha256=data["source_sha256"],
    )
