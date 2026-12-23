from dataclasses import replace
from datetime import UTC, datetime

from sqlalchemy import text
from sqlalchemy.orm import Session

from slate.db import jobs
from tests.listings import sample_listings


def test_list_listings_returns_the_seeded_samples(db: Session) -> None:
    stored = jobs.list_listings(db)
    assert len({s.id for s in stored}) == len(stored)
    samples = sorted(sample_listings(), key=lambda j: (j.source, j.source_id))
    assert [s.listing.source_id for s in stored] == [j.source_id for j in samples]
    for got, want in zip(stored, samples, strict=True):
        assert got.listing.observed == "present"
        assert got.listing.updated_at is not None and got.listing.updated_at.tzinfo is not None
        assert got.listing == replace(
            want, updated_at=got.listing.updated_at, last_seen_at=got.listing.last_seen_at
        )


def test_list_listings_reads_every_field_in_a_stable_order(db: Session) -> None:
    db.execute(
        text(
            "insert into jobs (source, source_id, title, company, location, deadline, url, skills, "
            "observed, updated_at) values "
            "('a_test', '2', 'Two', 'Co', 'Pune', null, 'https://example.com/2', '{}', 'present', now()), "
            "('a_test', '1', 'One', 'Co', 'Remote, India', '2027-01-01T10:00:00+05:30', "
            "'https://example.com/1', '{python,sql}', 'fetch_failed', '2026-11-01T00:00:00Z')"
        )
    )
    first, second, *rest = jobs.list_listings(db)
    assert [first.listing.source_id, second.listing.source_id] == ["1", "2"]
    assert rest and all(s.listing.source == "sample" for s in rest)
    one = first.listing
    assert (one.title, one.company, one.location, one.deadline, one.url) == (
        "One",
        "Co",
        "Remote, India",
        "2027-01-01T10:00:00+05:30",
        "https://example.com/1",
    )
    assert one.skills == ("python", "sql")
    assert one.observed == "fetch_failed"
    assert one.updated_at == datetime(2026, 11, 1, tzinfo=UTC)
    assert second.listing.deadline is None
    assert second.listing.skills == ()
