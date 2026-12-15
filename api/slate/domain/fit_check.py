"""How a resume fits one job posting's own requirements: a mark per requirement, a verdict from fixed
rules, what is holding the student back, and how to get closer. Deterministic: same input, same output.

Marks:
    met       every skill in the requirement (one, for "X, Y or Z") shows up on a resume line outside
              the skills list
    unproven  every skill is on the resume, but some only in the skills list (counts as met)
    missing   a skill is not on the resume, or the years or degree asked for are not there
    unknown   nothing Slate can check (no catalog skill, years or degree): shown, not counted

Verdict, in order:
    unclear         nothing countable at all, so no verdict rather than a false one
    not_yet         a years or degree minimum is missing, or more than half the counted minimum items are
    stretch         some minimum items are missing
    strong_fit      no minimum missing, at least one minimum item, and half the counted preferred met
    worth_applying  no minimum missing"""

import re
import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from slate.domain.jobs import HIDDEN, Listing, freshness, match
from slate.domain.requirements import Degree, Requirement, Requirements, degree_in, years_in
from slate.domain.resume import ParsedResume, total_experience_months
from slate.domain.roadmap import LearningStep, build_roadmap
from slate.domain.skills import find_known_skills, skills_section_lines

Mark = Literal["met", "unproven", "missing", "unknown"]
Verdict = Literal["not_yet", "stretch", "worth_applying", "strong_fit", "unclear"]

NOTE = (
    "This is a fit check against the posting's own requirements, not a hiring prediction. "
    "Slate has no data on who gets hired."
)
MAX_FIXES = 6
MAX_APPLY = 3
_RANK: dict[Degree, int] = {"bachelor": 1, "master": 2, "phd": 3}


@dataclass(frozen=True)
class Checked:
    requirement: Requirement
    mark: Mark
    resume_evidence: str | None


@dataclass(frozen=True)
class Fix:
    kind: Literal["resume_fix", "learn", "apply"]
    title: str
    detail: str
    eta_weeks: int | None = None
    job_id: uuid.UUID | None = None


@dataclass(frozen=True)
class FitCheck:
    verdict: Verdict
    minimum_met: int
    minimum_total: int
    preferred_met: int
    preferred_total: int
    holding_back: str | None
    checked: tuple[Checked, ...]
    fixes: tuple[Fix, ...]


@dataclass(frozen=True)
class _Evidence:
    proven: dict[str, str]  # skill -> first resume line showing it in use
    listed: set[str]  # skills on the resume at all


def _evidence(parsed: ParsedResume, source_text: str) -> _Evidence:
    listed_lines = skills_section_lines(source_text)
    proven: dict[str, str] = {}
    for index, line in enumerate(source_text.splitlines()):
        if index in listed_lines:
            continue
        for found in find_known_skills(line):
            proven.setdefault(found.skill, line.strip())
    return _Evidence(proven, {e.skill for e in parsed.skills} | set(proven))


def _resume_degree(parsed: ParsedResume) -> Degree | None:
    found = [d for d in (degree_in([e.degree]) for e in parsed.education) if d is not None]
    if not found:
        return None
    best: Degree = max(found, key=_RANK.__getitem__)
    return best


_ANY_OF = re.compile(r"\b(or|one of|any of|at least one|either)\b", re.I)


def _mark(item: Requirement, ev: _Evidence, months: int, degree: Degree | None) -> tuple[Mark, str | None]:
    if item.skills:
        # "Java, C++ or Python" asks for one of them; "Docker and Python" asks for both.
        if _ANY_OF.search(item.quote):
            proven = [s for s in item.skills if s in ev.proven]
            if proven:
                return "met", ev.proven[proven[0]]
            return ("unproven" if any(s in ev.listed for s in item.skills) else "missing"), None
        if any(s not in ev.listed for s in item.skills):
            return "missing", None
        if all(s in ev.proven for s in item.skills):
            return "met", ev.proven[item.skills[0]]
        return "unproven", None
    years = years_in([item.quote])
    if years is not None:
        return ("met" if months >= years * 12 else "missing"), None
    wanted = degree_in([item.quote])
    if wanted is not None:
        return ("met" if degree is not None and _RANK[degree] >= _RANK[wanted] else "missing"), None
    return "unknown", None


def _is_bar(item: Requirement) -> bool:
    """Years or degree: a hard bar, not a skill to learn."""
    return not item.skills and (years_in([item.quote]) is not None or degree_in([item.quote]) is not None)


def _holding_back(missing: list[Checked], months: int) -> str | None:
    if not missing:
        return None

    def order(c: Checked) -> int:
        quote = c.requirement.quote
        if not c.requirement.skills and years_in([quote]) is not None:
            return 0
        if not c.requirement.skills and degree_in([quote]) is not None:
            return 1
        return 2

    first = sorted(missing, key=order)[0]  # stable: posting order within each group
    quote = f'"{first.requirement.quote}"'
    kind = order(first)
    if kind == 0:
        return f"{quote}. Your resume shows {months} months of experience, internships included."
    if kind == 1:
        return f"{quote}. Your resume doesn't show this degree."
    return f"{quote}. Your resume doesn't mention {', '.join(first.requirement.skills)}."


def check_fit(
    parsed: ParsedResume,
    source_text: str,
    req: Requirements,
    listings: Sequence[tuple[uuid.UUID, Listing]],
    learning: Mapping[str, LearningStep],
    now: datetime | None = None,
) -> FitCheck:
    now = now or datetime.now(UTC)
    ev = _evidence(parsed, source_text)
    months = total_experience_months(parsed)
    degree = _resume_degree(parsed)
    checked = tuple(Checked(item, *_mark(item, ev, months, degree)) for item in req.items)

    def counted(kind: str) -> list[Checked]:
        return [c for c in checked if c.requirement.kind == kind and c.mark != "unknown"]

    minimum, preferred = counted("minimum"), counted("preferred")
    min_missing = [c for c in minimum if c.mark == "missing"]
    pref_met = sum(1 for c in preferred if c.mark != "missing")
    if not minimum and not preferred:
        verdict: Verdict = "unclear"  # nothing Slate can check: no verdict rather than a false one
    elif any(_is_bar(c.requirement) for c in min_missing) or len(min_missing) * 2 > len(minimum):
        verdict = "not_yet"
    elif min_missing:
        verdict = "stretch"
    elif minimum and pref_met * 2 >= len(preferred):
        verdict = "strong_fit"
    else:
        verdict = "worth_applying"

    return FitCheck(
        verdict=verdict,
        minimum_met=len(minimum) - len(min_missing),
        minimum_total=len(minimum),
        preferred_met=pref_met,
        preferred_total=len(preferred),
        holding_back=_holding_back(min_missing, months),
        checked=checked,
        fixes=_fixes(checked, parsed, ev, req, listings, learning, now),
    )


def _fixes(
    checked: tuple[Checked, ...],
    parsed: ParsedResume,
    ev: _Evidence,
    req: Requirements,
    listings: Sequence[tuple[uuid.UUID, Listing]],
    learning: Mapping[str, LearningStep],
    now: datetime,
) -> tuple[Fix, ...]:
    fixes: list[Fix] = []
    unproven = sorted(
        {
            s
            for c in checked
            if c.mark == "unproven"
            for s in c.requirement.skills
            if s in ev.listed and s not in ev.proven
        }
    )
    for skill in unproven:
        fixes.append(
            Fix(
                "resume_fix",
                f"Prove {skill}",
                f"You list {skill}, but no line shows you used it. "
                "Add one: what you built with it and the result.",
            )
        )
    asks_years = any(
        c.mark == "missing" and not c.requirement.skills and years_in([c.requirement.quote]) is not None
        for c in checked
    )
    if asks_years and any(e.months is None for e in parsed.experience):
        fixes.append(
            Fix(
                "resume_fix",
                "Put dates on your experience",
                "Slate counts months only from dated roles, and so do recruiters skimming. Add start and end "
                "dates to every role.",
            )
        )

    visible = [(job_id, item) for job_id, item in listings if freshness(item, now) not in HIDDEN]
    target = Listing(
        "posting", "this", "this", "", "", None, "", tuple(s for i in req.items for s in i.skills)
    )
    pool = [item for _, item in visible] + [target]
    milestones = {m.skill: m for m in build_roadmap(sorted(ev.listed), pool, learning, focus=target)}
    for kind in ("minimum", "preferred"):
        for c in checked:
            if c.requirement.kind != kind or c.mark != "missing":
                continue
            for skill in c.requirement.skills:
                m = milestones.pop(skill, None)
                if m is None:
                    continue
                where = "Required here" if kind == "minimum" else "Preferred here"
                others = m.demand - 1
                if others > 0:
                    detail = f"{where}, and asked for in {others} of {m.of - 1} other roles in Slate."
                else:
                    detail = f"{where}. No other role in Slate asks for it yet."
                fixes.append(Fix("learn", m.title, detail, eta_weeks=m.eta_weeks))

    have = sorted(ev.listed)
    apply = [
        (job_id, item)
        for job_id, item in sorted(visible, key=lambda pair: (pair[1].source, pair[1].source_id))
        if item.skills and match(have, item).match_score == 1.0
    ][:MAX_APPLY]
    for job_id, item in apply:
        fixes.append(
            Fix(
                "apply",
                f"{item.title} at {item.company}",
                "Look at this meanwhile: it asks only for skills you already have.",
                job_id=job_id,
            )
        )
    return tuple(fixes[:MAX_FIXES])
