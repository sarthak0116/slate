"""The refresh job: read every configured source, keep India intern and entry listings, and store them.

Run with `uv run python -m slate.feeds`. Each source writes in its own transaction, so one failing
source never undoes another. Only this job talks to outside sources; API requests read stored rows."""

import logging
from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy import Engine

from slate.db import jobs as repo
from slate.db.engine import session_scope
from slate.domain.jobs import Listing, location_candidates
from slate.domain.skills import find_known_skills, normalize
from slate.feeds.normalize import classify_level, in_india
from slate.feeds.sources import (
    Fetch,
    FetchError,
    Posting,
    SourceConfig,
    fetch_adzuna,
    fetch_board,
    load_config,
)
from slate.settings import Settings

log = logging.getLogger("slate.feeds")

PURGE_AFTER_DAYS = 14


@dataclass(frozen=True)
class Report:
    stored: int
    dropped_level: int
    dropped_place: int
    failed: tuple[str, ...]
    skipped: tuple[str, ...]
    purged: int


@dataclass
class _Tally:
    stored: int = 0
    dropped_level: int = 0
    dropped_place: int = 0
    failed: list[str] = field(default_factory=list)


def _key(title: str, company: str, location: str) -> tuple[str, str, str]:
    place = location_candidates(location)
    return normalize(title), normalize(company), place[0] if place else ""


def _keep(posting: Posting, tally: _Tally) -> Listing | None:
    if not in_india(posting.location, posting.remote):
        tally.dropped_place += 1
        return None
    level = classify_level(posting.title, posting.text)
    if level not in ("intern", "entry"):
        tally.dropped_level += 1
        return None
    skills = sorted({e.skill for e in find_known_skills(f"{posting.title}\n{posting.text}")})
    return Listing(
        source=posting.source,
        source_id=posting.source_id,
        title=posting.title,
        company=posting.company,
        location=posting.location,
        deadline=posting.deadline,
        url=posting.url,
        skills=tuple(skills),
        level="intern" if level == "intern" else "entry",
        source_name=posting.source_name,
        posted_at=posting.posted_at,
    )


def refresh(
    engine: Engine, settings: Settings, fetch: Fetch, now: datetime, config: SourceConfig | None = None
) -> Report:
    config = config or load_config()
    tally = _Tally()
    seen: set[tuple[str, str, str]] = set()

    for board in config.boards:
        source = f"{board.system}:{board.slug}"
        try:
            postings = fetch_board(board, fetch)
        except Exception as exc:  # one board's failure never stops the others
            # A FetchError's text has no query string; for anything else log only its type.
            log.warning(
                "refresh failed for %s: %s",
                source,
                exc if isinstance(exc, FetchError) else type(exc).__name__,
            )
            tally.failed.append(source)
            with session_scope(engine) as session:
                repo.mark_failed(session, source)
            continue
        kept = [item for item in (_keep(p, tally) for p in postings) if item is not None]
        seen.update(_key(item.title, item.company, item.location) for item in kept)
        with session_scope(engine) as session:
            repo.upsert_source(session, source, kept, now, complete=True)
        tally.stored += len(kept)

    skipped: tuple[str, ...] = ()
    if not (settings.adzuna_app_id and settings.adzuna_app_key):
        log.warning("Adzuna skipped: ADZUNA_APP_ID and ADZUNA_APP_KEY are not set")
        skipped = ("adzuna",)
    else:
        app_id, app_key = settings.adzuna_app_id, settings.adzuna_app_key.get_secret_value()
        found: dict[str, Listing] = {}
        for query in config.adzuna_queries:
            for page in range(1, config.adzuna_pages + 1):
                try:
                    postings = fetch_adzuna(query, page, app_id, app_key, fetch)
                except Exception as exc:  # never log the URL: it carries the key
                    reason = exc if isinstance(exc, FetchError) else type(exc).__name__
                    log.warning("refresh failed for adzuna (%r page %d): %s", query, page, reason)
                    if "adzuna" not in tally.failed:
                        tally.failed.append("adzuna")
                    break
                for posting in postings:
                    item = _keep(posting, tally)
                    if item is None or item.source_id in found:
                        continue
                    if _key(item.title, item.company, item.location) in seen:
                        continue  # the company board's copy has the full text
                    found[item.source_id] = item
                if len(postings) < 50:
                    break
        with session_scope(engine) as session:
            repo.upsert_source(session, "adzuna", list(found.values()), now, complete=False)
        tally.stored += len(found)

    with session_scope(engine) as session:
        purged = repo.purge(session, now, PURGE_AFTER_DAYS)

    return Report(
        stored=tally.stored,
        dropped_level=tally.dropped_level,
        dropped_place=tally.dropped_place,
        failed=tuple(tally.failed),
        skipped=skipped,
        purged=purged,
    )
