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
from collections.abc import Collection, Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Literal, NamedTuple

from slate.domain.errors import DomainError
from slate.domain.skills import SOFT_SKILLS, listed_key, normalize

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


class Match(NamedTuple):
    match_score: float
    # For ordering only, never shown: see _fit_rank.
    fit_rank: float
    matched_skills: tuple[str, ...]
    missing_skills: tuple[str, ...]
    reason: str


class JobCard(NamedTuple):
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
    return _split(skill_keys(resume_skills), listing).match()


def skill_keys(skills: Iterable[str]) -> set[str]:
    """The skills as `match` compares them."""
    return {normalize(s) for s in ([skills] if isinstance(skills, str) else skills)}


def listing_keys(listing: Listing) -> set[str]:
    """The distinct skills a listing names, as `match` compares them."""
    return {key for key in map(listed_key, listing.skills) if key}


class _Split(NamedTuple):
    """A listing's distinct skills, normalized -> its own wording, and how they rank it."""

    fit_rank: float
    matched: dict[str, str]
    missing: dict[str, str]

    def match(self) -> Match:
        ours, theirs = tuple(self.matched.values()), tuple(self.missing.values())
        total = len(ours) + len(theirs)
        score = round(len(ours) / total, 2) if total else 0.0
        return Match(score, self.fit_rank, ours, theirs, _reason(ours, theirs))


def _split(have: set[str], listing: Listing) -> _Split:
    matched: dict[str, str] = {}
    missing: dict[str, str] = {}
    for skill in listing.skills:
        key = listed_key(skill)
        if key:
            # The first wording seen is the one kept.
            (matched if key in have else missing).setdefault(key, skill.strip())
    return _Split(_fit_rank(matched, missing), matched, missing)


def _fit_rank(matched: Collection[str], missing: Collection[str]) -> float:
    """The share of skills matched, held back while there is little to go on: having 2 of 3 ranks above
    having the only 1 a listing names. Soft skills count for a tenth of a tool. Takes normalized skills."""

    def weigh(skills: Collection[str]) -> float:
        soft = len(SOFT_SKILLS.intersection(skills))
        return len(skills) - soft + soft * 0.1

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
    plain = re.escape(normalize(phrase))
    # The text first, then the check before it: searching for plain text is the faster way in.
    return re.compile(rf"{plain}(?<![\w+#]{plain})(?![\w+#])")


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
    have = skill_keys(resume_skills)
    q = phrase_pattern(query) if normalize(query) else None
    place = location_candidates(location)[:1]
    found: list[tuple[Listing, Freshness, _Split]] = []
    for item in listings:
        if place and place[0] not in location_candidates(item.location):
            continue
        if q and not (q.search(normalize(item.title)) or any(map(q.search, map(listed_key, item.skills)))):
            continue
        state = freshness(item, now)
        if state not in HIDDEN:
            found.append((item, state, _split(have, item)))
    if newest_first:
        # Newest first, undated last; ties on (source, source_id) so the order never depends on input.
        found.sort(key=lambda f: (f[0].source, f[0].source_id))
        found.sort(
            key=lambda f: f[0].posted_at.timestamp() if f[0].posted_at else float("-inf"), reverse=True
        )
    else:
        found.sort(key=lambda f: (-f[2].fit_rank, f[0].source, f[0].source_id))
    # Cards are made after the cut, so the listings beyond it cost no more than their rank.
    return tuple(_card(*f) for f in found[:limit])


def _card(item: Listing, state: Freshness, split: _Split) -> JobCard:
    m = split.match()
    return JobCard(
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
