"""The old curated sample listings, kept as test fixtures only. Real listings come from slate.feeds."""

import json
import uuid
from collections.abc import Iterable
from pathlib import Path

from sqlalchemy import Connection, Engine, text

from slate.domain.jobs import Listing

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "sample_jobs.json"


def sample_listings() -> tuple[Listing, ...]:
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    return tuple(
        Listing(
            source=row["source"],
            source_id=row["sourceId"],
            title=row["title"],
            company=row["company"],
            location=row["location"],
            deadline=row["deadline"],
            url=row["url"],
            skills=tuple(row["skills"]),
        )
        for row in data["listings"]
    )


_UPSERT = text(
    "insert into jobs (source, source_id, title, company, location, deadline, url, skills, observed, "
    "level, source_name, posted_at) values (:source, :source_id, :title, :company, :location, :deadline, "
    ":url, :skills, :observed, :level, :source_name, :posted_at) "
    "on conflict (source, source_id) do update set title = excluded.title returning source_id, id"
)


def insert_listings(bind: Engine | Connection, listings: Iterable[Listing]) -> dict[str, uuid.UUID]:
    """Insert (or keep) the listings; returns their ids keyed by source_id."""
    rows = [
        {
            "source": item.source,
            "source_id": item.source_id,
            "title": item.title,
            "company": item.company,
            "location": item.location,
            "deadline": item.deadline,
            "url": item.url,
            "skills": list(item.skills),
            "observed": item.observed,
            "level": item.level,
            "source_name": item.source_name,
            "posted_at": item.posted_at,
        }
        for item in listings
    ]

    def run(connection: Connection) -> dict[str, uuid.UUID]:
        return {row.source_id: row.id for r in rows for row in connection.execute(_UPSERT, r)}

    if isinstance(bind, Engine):
        with bind.begin() as connection:
            return run(connection)
    return run(bind)
