"""Target versions (user-pasted job descriptions). Every query takes the owner's id and filters by it."""

import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from typing import Any, cast

from sqlalchemy import Exists, func, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.orm import Session, aliased

from slate.db.models import Target as TargetRow
from slate.domain.targets import Label, Target


@dataclass(frozen=True)
class StoredTarget:
    target: Target
    version: int
    created_at: datetime
    requirements: dict[str, Any] | None = None


@dataclass(frozen=True)
class TargetListItem:
    id: uuid.UUID
    parent_id: uuid.UUID | None
    root_id: uuid.UUID
    version: int
    title: str
    organization: str
    raw_sha256: str
    source_url: str | None
    label: str
    created_at: datetime


def create(
    session: Session, user_id: uuid.UUID, target: Target, requirements: dict[str, Any] | None = None
) -> StoredTarget:
    """Store a new target, or a revision as the next version of its lineage.
    For a revision, call lock_user first in the same transaction."""
    version = 1
    if target.parent_id is not None:
        latest = select(func.max(TargetRow.version)).where(
            TargetRow.user_id == user_id, TargetRow.root_id == target.root_id
        )
        version = session.execute(latest).scalar_one() + 1
    row = TargetRow(
        id=target.id,
        user_id=user_id,
        parent_id=target.parent_id,
        root_id=target.root_id,
        version=version,
        title=target.title,
        organization=target.organization,
        raw_text=target.raw_text,
        raw_sha256=target.raw_sha256,
        source_url=target.source_url,
        label=target.label,
        requirements=requirements,
    )
    session.add(row)
    session.flush()
    return _stored(row)


def get(session: Session, user_id: uuid.UUID, target_id: uuid.UUID) -> StoredTarget | None:
    row = session.scalars(
        select(TargetRow).where(TargetRow.id == target_id, TargetRow.user_id == user_id)
    ).first()
    return None if row is None else _stored(row)


def has_newer(user_id: uuid.UUID, target_id: uuid.UUID) -> Exists:
    """Whether the lineage has a version after this one, as a condition to select."""
    given = aliased(TargetRow)
    return (
        select(TargetRow.id)
        .join(given, (TargetRow.root_id == given.root_id) & (TargetRow.user_id == given.user_id))
        .where(given.id == target_id, given.user_id == user_id, TargetRow.version > given.version)
        .exists()
    )


def get_many(
    session: Session, user_id: uuid.UUID, target_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, StoredTarget]:
    """The versions found, by id, in one query."""
    wanted = list(target_ids)
    if not wanted:
        return {}
    statement = select(TargetRow).where(TargetRow.id.in_(wanted), TargetRow.user_id == user_id)
    return {row.id: _stored(row) for row in session.scalars(statement)}


def newest_of(
    session: Session, user_id: uuid.UUID, target_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, StoredTarget]:
    """For each version, the newest version of its lineage, in one query."""
    wanted = list(target_ids)
    if not wanted:
        return {}
    given = aliased(TargetRow)
    statement = (
        select(given.id, TargetRow)
        .join(TargetRow, (TargetRow.root_id == given.root_id) & (TargetRow.user_id == given.user_id))
        .where(given.id.in_(wanted), given.user_id == user_id)
        .order_by(given.id, TargetRow.version.desc())
        .ext(distinct_on(given.id))
    )
    return {target_id: _stored(row) for target_id, row in session.execute(statement)}


def lineage_ids(session: Session, user_id: uuid.UUID, root_id: uuid.UUID) -> set[uuid.UUID]:
    statement = select(TargetRow.id).where(TargetRow.user_id == user_id, TargetRow.root_id == root_id)
    return set(session.scalars(statement))


def list_for_user(session: Session, user_id: uuid.UUID) -> list[TargetListItem]:
    statement = (
        select(
            TargetRow.id,
            TargetRow.parent_id,
            TargetRow.root_id,
            TargetRow.version,
            TargetRow.title,
            TargetRow.organization,
            TargetRow.raw_sha256,
            TargetRow.source_url,
            TargetRow.label,
            TargetRow.created_at,
        )
        .where(TargetRow.user_id == user_id)
        .order_by(TargetRow.created_at.desc(), TargetRow.version.desc())
    )
    return [TargetListItem(**row._mapping) for row in session.execute(statement)]


def _stored(row: TargetRow) -> StoredTarget:
    target = Target(
        id=row.id,
        root_id=row.root_id,
        parent_id=row.parent_id,
        title=row.title,
        organization=row.organization,
        raw_text=row.raw_text,
        raw_sha256=row.raw_sha256,
        source_url=row.source_url,
        label=cast(Label, row.label),
    )
    return StoredTarget(
        target=target, version=row.version, created_at=row.created_at, requirements=row.requirements
    )
