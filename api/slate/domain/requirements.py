"""A job posting's requirements: minimum and preferred items, years of experience and degree.

`requirements_by_rules` is the deterministic reading, used when the model is not called or fails. It reads
the posting's own headings ("Basic Qualifications", "Minimum qualifications:", "Preferred
qualifications", "What we need to see", "Ways to stand out"...). Without headings, every line naming a
catalog skill becomes a minimum item. Every item's quote is a stretch of the posting itself."""

import re
from dataclasses import dataclass
from typing import Any, Literal

from slate.domain.skills import find_known_skills

Kind = Literal["minimum", "preferred"]
Degree = Literal["bachelor", "master", "phd"]

MAX_ITEMS = 25
MAX_QUOTE = 300
_DEGREE_RANK: dict[Degree, int] = {"bachelor": 1, "master": 2, "phd": 3}


@dataclass(frozen=True)
class Requirement:
    kind: Kind
    text: str
    quote: str  # verbatim from the posting
    skills: tuple[str, ...]


@dataclass(frozen=True)
class Requirements:
    items: tuple[Requirement, ...]
    years_min: int | None
    degree: Degree | None
    by: Literal["model", "rules"]


_BULLET = re.compile(r"^[\s\-–—•*·▪●◦]+")
_MIN_HEAD = re.compile(
    r"^(basic|minimum|required|must[- ]have|key (skills|requirements|qualifications))\b.{0,40}$"
    r"|^(requirements|qualifications|what we need to see"
    r"|what you('|’)ll need|what you need|who you are|you have|you should have|eligibility)\b.{0,20}$",
    re.I,
)
_PREF_HEAD = re.compile(
    r"^(preferred|nice[- ]to[- ]have|good[- ]to[- ]have|bonus|ways to stand out|additional|desired)"
    r"\b.{0,40}$",
    re.I,
)
_OTHER_HEAD = re.compile(
    r"^(about|description|responsibilities|what you('|’)ll do|the role|overview|benefits|perks|why|our|job"
    r"|who we are|location|salary|compensation|team|key)\b.{0,40}$",
    re.I,
)
_YEARS = re.compile(r"\b(\d{1,2}) {0,3}(?:\+|(?:-|–|to) {0,3}\d{1,2})? {0,3}\+? {0,3}(?:years?|yrs?)\b", re.I)
_DEGREES: tuple[tuple[Degree, re.Pattern[str]], ...] = (
    ("phd", re.compile(r"\b(ph\.? ?d|doctorate|doctoral)\b", re.I)),
    ("master", re.compile(r"\b(master|masters|master's|m\.? ?tech|m\.?sc|mba)\b", re.I)),
    (
        "bachelor",
        re.compile(r"\b(bachelor|bachelors|bachelor's|b\.? ?tech|b\.?e\.?|b\.?sc|undergraduate)\b", re.I),
    ),
)


def skills_in(text: str) -> tuple[str, ...]:
    return tuple(sorted({e.skill for e in find_known_skills(text)}))


def years_in(lines: list[str]) -> int | None:
    """The highest stated minimum years of experience, from lines that talk about experience."""
    found = [int(m.group(1)) for line in lines if "experience" in line.lower() for m in _YEARS.finditer(line)]
    return max(found) if found else None


def degree_in(lines: list[str]) -> Degree | None:
    """The lowest degree the lines ask for ("Bachelor's or Master's" asks for a bachelor's)."""
    found: list[Degree] = [level for line in lines for level, pattern in _DEGREES if pattern.search(line)]
    if not found:
        return None
    lowest: Degree = min(found, key=_DEGREE_RANK.__getitem__)
    return lowest


def _heading(line: str) -> Kind | Literal["other"] | None:
    bare = line.rstrip(":").strip()
    # Headings are short; "Team player who loves challenges" is a requirement, not a heading.
    if len(line) > 60 or len(bare.split()) > 6:
        return None
    if _PREF_HEAD.match(bare):
        return "preferred"
    if _MIN_HEAD.match(bare):
        return "minimum"
    if (_OTHER_HEAD.match(bare) and len(bare.split()) <= 3) or (line.endswith(":") and len(line) <= 40):
        return "other"
    return None


def requirements_by_rules(text: str) -> Requirements:
    lines = [_BULLET.sub("", raw).strip() for raw in text.splitlines()]
    items: list[Requirement] = []
    kind: Kind | None = None
    headed = False
    for line in lines:
        if not line:
            continue
        head = _heading(line)
        if head in ("minimum", "preferred"):
            kind, headed = head, True
            continue
        if head == "other":
            kind = None
            continue
        if kind is not None and len(items) < MAX_ITEMS:
            quote = line[:MAX_QUOTE]
            items.append(Requirement(kind, quote, quote, skills_in(quote)))
    if not headed:
        seen: set[str] = set()
        for line in lines:
            quote = line[:MAX_QUOTE]
            found = skills_in(quote) if quote else ()
            if found and quote not in seen and len(items) < MAX_ITEMS:
                seen.add(quote)
                items.append(Requirement("minimum", quote, quote, found))
    basis = [i.text for i in items if i.kind == "minimum"] if headed else [line for line in lines if line]
    return Requirements(tuple(items), years_in(basis), degree_in(basis), "rules")


def to_json(r: Requirements) -> dict[str, Any]:
    return {
        "items": [
            {"kind": i.kind, "text": i.text, "quote": i.quote, "skills": list(i.skills)} for i in r.items
        ],
        "yearsMin": r.years_min,
        "degree": r.degree,
        "by": r.by,
    }


def from_json(data: dict[str, Any]) -> Requirements:
    return Requirements(
        items=tuple(
            Requirement(i["kind"], i["text"], i["quote"], tuple(i["skills"])) for i in data.get("items", [])
        ),
        years_min=data.get("yearsMin"),
        degree=data.get("degree"),
        by=data.get("by", "rules"),
    )
