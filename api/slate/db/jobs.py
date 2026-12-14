"""Job listings. Jobs are shared reference data, so these queries take no user id."""

import uuid
from dataclasses import dataclass
from typing import Literal, cast

from sqlalchemy import select
from sqlalchemy.orm import Session

from slate.db.models import Job
from slate.domain.jobs import Listing, Observation


@dataclass(frozen=True)
class StoredListing:
    id: uuid.UUID
    listing: Listing


def list_listings(session: Session) -> tuple[StoredListing, ...]:
    """Every listing, ordered by (source, source_id)."""
    rows = session.scalars(select(Job).order_by(Job.source, Job.source_id))
    return tuple(StoredListing(row.id, _listing(row)) for row in rows)


def get(session: Session, job_id: uuid.UUID) -> StoredListing | None:
    row = session.get(Job, job_id)
    return None if row is None else StoredListing(row.id, _listing(row))


def _listing(row: Job) -> Listing:
    return Listing(
        source=row.source,
        source_id=row.source_id,
        title=row.title,
        company=row.company,
        location=row.location,
        deadline=row.deadline,
        url=row.url,
        skills=tuple(row.skills),
        updated_at=row.updated_at,
        observed=cast(Observation, row.observed),
        level=cast(Literal["intern", "entry"], row.level),
        source_name=row.source_name,
        posted_at=row.posted_at,
        last_seen_at=row.last_seen_at,
    )
