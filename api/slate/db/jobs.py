"""Job listings. Jobs are shared reference data, so these queries take no user id. The refresh job
(slate.feeds) is the only writer."""

import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal, cast

from sqlalchemy import select, text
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


def get_many(session: Session, job_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, StoredListing]:
    """The listings found, by id, in one query."""
    rows = session.scalars(select(Job).where(Job.id.in_(list(job_ids))))
    return {row.id: StoredListing(row.id, _listing(row)) for row in rows}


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


_UPSERT = text(
    "insert into jobs (source, source_id, title, company, location, deadline, url, skills, observed, "
    "level, source_name, posted_at, last_seen_at, updated_at) values (:source, :source_id, :title, "
    ":company, :location, :deadline, :url, :skills, 'present', :level, :source_name, :posted_at, :now, :now) "
    "on conflict (source, source_id) do update set title = excluded.title, company = excluded.company, "
    "location = excluded.location, deadline = excluded.deadline, url = excluded.url, "
    "skills = excluded.skills, "
    "observed = 'present', level = excluded.level, source_name = excluded.source_name, "
    "posted_at = excluded.posted_at, last_seen_at = excluded.last_seen_at, updated_at = excluded.updated_at"
)


def upsert_source(
    session: Session, source: str, listings: Sequence[Listing], now: datetime, complete: bool
) -> None:
    """Store what one source returned, seen at `now`. A complete source (a company board) lists every
    opening, so its other rows are no longer listed; a partial one (an Adzuna search) proves nothing."""
    for item in listings:
        session.execute(
            _UPSERT,
            {
                "source": source,
                "source_id": item.source_id,
                "title": item.title,
                "company": item.company,
                "location": item.location,
                "deadline": item.deadline,
                "url": item.url,
                "skills": list(item.skills),
                "level": item.level,
                "source_name": item.source_name,
                "posted_at": item.posted_at,
                "now": now,
            },
        )
    if complete:
        session.execute(
            text(
                "update jobs set observed = 'missing_after_complete_refresh', updated_at = :now "
                "where source = :source and observed <> 'missing_after_complete_refresh' "
                "and not (source_id = any(:ids))"
            ),
            {"source": source, "ids": [item.source_id for item in listings], "now": now},
        )


def mark_failed(session: Session, source: str) -> None:
    """The source could not be read: its listed rows become unknown, never no longer listed."""
    session.execute(
        text("update jobs set observed = 'fetch_failed' where source = :source and observed = 'present'"),
        {"source": source},
    )


def purge(session: Session, now: datetime, after_days: int) -> int:
    """Delete refresh-owned rows not seen for `after_days`, except rows a draft still points at."""
    result = session.execute(
        text(
            "delete from jobs where (source = 'adzuna' or source like '%:%') "
            "and last_seen_at < :cutoff and not exists (select 1 from drafts d where d.job_id = jobs.id)"
        ),
        {"cutoff": now - timedelta(days=after_days)},
    )
    return int(getattr(result, "rowcount", 0) or 0)
