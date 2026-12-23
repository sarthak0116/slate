"""Job matching, location filtering, freshness and search. Pure functions, no I/O.

Freshness vocabulary:
    active            seen in the latest complete refresh and not past the stale cutoff
    stale             still listed, but not updated for more than STALE_AFTER_DAYS (an age warning only)
    no_longer_listed  absent after a successful complete refresh of its source; never "expired",
                      because the posting may have been filled, paused, renamed or briefly removed
    unknown           the last refresh failed or was partial, so there is no evidence either way; an
                      Adzuna listing not seen for more than ADZUNA_UNKNOWN_AFTER_DAYS is unknown too
    closed            the source confirmed it closed, or a source-stated deadline has provably passed

Location limits: "Remote, US", "Remote - US" and "Remote (US)" are not treated as equal, and no
place database is used, so a region and a city cannot be told apart.
"""

import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Literal

from slate.domain.errors import DomainError
from slate.domain.skills import SOFT_SKILLS, normalize

Freshness = Literal["active", "stale", "no_longer_listed", "unknown", "closed"]
# What the latest refresh of the listing's source reported for it.
Observation = Literal["present", "missing_after_complete_refresh", "fetch_failed", "source_closed"]

STALE_AFTER_DAYS = 30
# A student cannot apply to these, so search leaves them out.
HIDDEN: frozenset[Freshness] = frozenset({"closed", "no_longer_listed"})
MAX_RESULTS = 500
# An Adzuna search is not a complete list, so absence proves nothing; only age turns it unknown.
ADZUNA_UNKNOWN_AFTER_DAYS = 3

_LOCATION_ALIASES = {
    "bangalore": "bengaluru",
    "gurgaon": "gurugram",
    "bombay": "mumbai",
    "new delhi": "delhi",
}


class JobsError(DomainError):
    pass


@dataclass(frozen=True)
class Listing:
    """A stored job listing. Identity is (source, source_id)."""

    source: str
    source_id: str
    title: str
    company: str
    location: str
    deadline: str | None
    url: str
    skills: tuple[str, ...]
    updated_at: datetime | None = None
    observed: Observation = "present"
    level: Literal["intern", "entry"] = "entry"
    # Display name of where it came from, e.g. "Stripe careers page" or "Adzuna".
    source_name: str = ""
    posted_at: datetime | None = None
    last_seen_at: datetime | None = None


@dataclass(frozen=True)
class Match:
    match_score: float
    # For ordering only, never shown: see _fit_rank.
    fit_rank: float
    matched_skills: tuple[str, ...]
    missing_skills: tuple[str, ...]
    reason: str


@dataclass(frozen=True)
class JobCard:
    source: str
    source_id: str
    title: str
    company: str
    location: str
    deadline: str | None
    url: str
    match_score: float
    fit_rank: float
    matched_skills: tuple[str, ...]
    missing_skills: tuple[str, ...]
    reason: str
    freshness: Freshness
    level: Literal["intern", "entry"] = "entry"
    source_name: str = ""
    posted_at: datetime | None = None


def match(resume_skills: Iterable[str], listing: Listing) -> Match:
    """Split the listing's distinct required skills into matched and missing, then score and explain
    that one split. Both lists keep the listing's own wording and first-seen order."""
    if isinstance(resume_skills, str):
        resume_skills = [resume_skills]
    have = {normalize(s) for s in resume_skills}
    matched: list[str] = []
    missing: list[str] = []
    seen: set[str] = set()
    for skill in listing.skills:
        key = normalize(skill)
        if not key or key in seen:
            continue
        seen.add(key)
        (matched if key in have else missing).append(skill.strip())
    total = len(matched) + len(missing)
    score = round(len(matched) / total, 2) if total else 0.0
    return Match(
        score, _fit_rank(matched, missing), tuple(matched), tuple(missing), _reason(matched, missing)
    )


def _fit_rank(matched: Sequence[str], missing: Sequence[str]) -> float:
    """The share of skills matched, held back while there is little to go on: having 2 of 3 ranks above
    having the only 1 a listing names. Soft skills count for a tenth of a tool."""

    def weigh(skills: Sequence[str]) -> float:
        return sum(0.1 if normalize(s) in SOFT_SKILLS else 1.0 for s in skills)

    have = weigh(matched)
    return round(have / (have + weigh(missing) + 2), 4)


def _reason(matched: Sequence[str], missing: Sequence[str]) -> str:
    total = len(matched) + len(missing)
    if total == 0:
        return "This listing names no required skills, so there is nothing to match against."
    noun = "skill" if total == 1 else "skills"
    if not matched:
        return f"Matches none of the {total} required {noun}. Missing: {', '.join(missing)}."
    reason = f"Matches {len(matched)} of {total} required {noun}: {', '.join(matched)}."
    if missing:
        reason += f" Missing: {', '.join(missing)}."
    return reason


def location_candidates(location: str) -> tuple[str, ...]:
    """Every canonical place a location label names, in order, without repeats.

    "Pune, Mumbai" gives ("pune", "mumbai"); separators are comma, semicolon and slash, and aliases
    apply per part. A "remote" part is tied to each other part as its region, in either order:
    "Remote, India" and "India, Remote" both give ("remote india", "india"), so a plain "remote"
    search never drops a region restriction. A region and a city cannot be told apart, so
    "Remote / Mumbai" gives ("remote mumbai", "mumbai") the same way."""
    text = " ".join(location.casefold().split())
    parts: list[str] = []
    for part in re.split(r"[,;/]", text):
        part = _LOCATION_ALIASES.get(part.strip(), part.strip())
        if part and part not in parts:
            parts.append(part)
    if "remote" not in parts or len(parts) == 1:
        return tuple(parts)
    places = [part for part in parts if part != "remote"]
    return (*(f"remote {place}" for place in places), *places)


def phrase_pattern(phrase: str) -> re.Pattern[str]:
    """Finds the normalized phrase as whole tokens only, so "java" never matches "javascript"."""
    return re.compile(r"(?<![\w+#])" + re.escape(normalize(phrase)) + r"(?![\w+#])")


def _require_aware(now: datetime) -> None:
    if now.tzinfo is None:
        raise JobsError("now_not_timezone_aware", "The current time must carry a timezone.")


def _deadline_passed(deadline: str | None, now: datetime) -> bool:
    """True only when the deadline is provably past. A missing, unparseable or naive date-time
    deadline is unknown evidence, and a listing is never closed on unknown evidence.

    A date-only deadline has passed once that date has ended in every timezone (the last one is
    UTC-12), that is from 12:00 UTC on the next day."""
    if not deadline:
        return False
    try:
        day = date.fromisoformat(deadline)
    except ValueError:
        pass
    else:
        # now >= (day + 1 day) at 12:00 UTC, written without building a datetime that could overflow.
        return (now.astimezone(UTC) - timedelta(days=1, hours=12)).date() >= day
    try:
        then = datetime.fromisoformat(deadline)
    except ValueError:
        return False
    return then.tzinfo is not None and now > then


def freshness(listing: Listing, now: datetime) -> Freshness:
    """Freshness state of one listing at `now`, which must be timezone-aware."""
    _require_aware(now)
    if listing.observed == "source_closed" or _deadline_passed(listing.deadline, now):
        return "closed"
    if listing.observed == "fetch_failed":
        return "unknown"
    if listing.observed == "missing_after_complete_refresh":
        return "no_longer_listed"
    seen = listing.last_seen_at
    if listing.source == "adzuna" and seen is not None and seen.tzinfo is not None:
        if (now - seen).total_seconds() / 86400 > ADZUNA_UNKNOWN_AFTER_DAYS:
            return "unknown"
    # A naive updated_at has no knowable age, so it stays active like a missing one.
    updated = listing.updated_at
    if updated is not None and updated.tzinfo is not None:
        if (now - updated).total_seconds() / 86400 > STALE_AFTER_DAYS:
            return "stale"
    return "active"


def search_jobs(
    query: str,
    location: str,
    resume_skills: Iterable[str],
    listings: Iterable[Listing],
    now: datetime | None = None,
    *,
    newest_first: bool = False,
    limit: int = MAX_RESULTS,
) -> tuple[JobCard, ...]:
    """Listings whose title or a skill contains `query` as whole words and that name the first place in
    `location`, best match first. Ties break on (source, source_id), so the order never depends on
    input order."""
    now = now or datetime.now(UTC)
    _require_aware(now)
    if isinstance(resume_skills, str):
        resume_skills = [resume_skills]
    resume_skills = list(resume_skills)
    q = phrase_pattern(query) if normalize(query) else None
    place = location_candidates(location)[:1]
    cards: list[JobCard] = []
    for item in listings:
        if q and not any(q.search(normalize(text)) for text in (item.title, *item.skills)):
            continue
        if place and place[0] not in location_candidates(item.location):
            continue
        state = freshness(item, now)
        if state in HIDDEN:
            continue
        m = match(resume_skills, item)
        cards.append(
            JobCard(
                source=item.source,
                source_id=item.source_id,
                title=item.title,
                company=item.company,
                location=item.location,
                deadline=item.deadline,
                url=item.url,
                match_score=m.match_score,
                fit_rank=m.fit_rank,
                matched_skills=m.matched_skills,
                missing_skills=m.missing_skills,
                reason=m.reason,
                freshness=state,
                level=item.level,
                source_name=item.source_name,
                posted_at=item.posted_at,
            )
        )
    if newest_first:
        # Newest first, undated last; ties on (source, source_id) so the order never depends on input.
        cards.sort(key=lambda c: (c.source, c.source_id))
        cards.sort(key=lambda c: c.posted_at.timestamp() if c.posted_at else float("-inf"), reverse=True)
        return tuple(cards[:limit])
    return tuple(sorted(cards, key=lambda c: (-c.fit_rank, c.source, c.source_id))[:limit])
