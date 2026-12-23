"""A resume's score from a fixed checklist. The same resume always gets the same score, and every
lost point is named, so the number can be explained and acted on. Nothing here calls a model."""

import re
from dataclasses import dataclass, replace

from slate.domain.resume import ParsedResume


@dataclass(frozen=True)
class Check:
    id: str
    label: str
    points: int
    max: int
    detail: str


@dataclass(frozen=True)
class Score:
    total: int
    checks: tuple[Check, ...]


_EMAIL = re.compile(r"[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,6}")
_PHONE = re.compile(r"\+?\d[\d ().-]{6,22}\d")
_BULLET = re.compile(r"^\s*[•\-*–▪●◦]\s*")
_YEAR = re.compile(r"\b(?:19|20)\d{2}\b")
_MONTH = re.compile(
    r"\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b|\b\d{1,3}\s*months?\b", re.I
)
_FIRST_PERSON = re.compile(r"\bI\b|\b(?:my|me|myself)\b", re.I)
_HEADINGS = {
    "education": re.compile(r"^(?:education|academics?|academic background|qualifications?)\s*:?$", re.I),
    "experience": re.compile(
        r"^(?:(?:work |professional |relevant )?experience|employment(?: history)?|internships?|"
        r"work history)\s*:?$",
        re.I,
    ),
    "skills": re.compile(r"^(?:(?:technical |key |core )?skills|tools|technologies)\b.*$", re.I),
}
_ANY_HEADING = re.compile(
    r"^(?:education|academics?|qualifications?|experience|work experience|professional experience|employment|"
    r"internships?|projects?|skills|technical skills|certifications?|achievements|awards|summary|objective|"
    r"other|interests|hobbies|references|languages|publications|activities)\s*:?$",
    re.I,
)
_WEAK_STARTS = {"worked", "helped", "assisted", "participated", "involved", "responsible", "tasked", "duties"}
_STRONG_IRREGULAR = {
    "built",
    "led",
    "ran",
    "made",
    "grew",
    "wrote",
    "won",
    "drove",
    "taught",
    "set",
    "cut",
    "shipped",
    "sold",
    "found",
    "began",
    "rebuilt",
    "spearheaded",
    "own",
    "owned",
}


# Under this many words a resume shows too little to be called good, whatever else it does right. The web
# app calls 70 and up "good".
_SHORT_WORDS = 150
_SHORT_MAX_TOTAL = 69


def score_resume(source_text: str, parsed: ParsedResume) -> Score:
    lines = [line.strip() for line in source_text.splitlines()]
    bullets = [_BULLET.sub("", line) for line in lines if _BULLET.match(line) and _BULLET.sub("", line)]
    checks: tuple[Check, ...] = (
        _contact(source_text),
        _sections(lines, parsed),
        _skills(parsed),
        _numbers(bullets),
        _verbs(bullets),
        _dates(lines),
        _length(source_text),
        _voice(source_text),
    )
    total = sum(c.points for c in checks)
    if len(source_text.split()) < _SHORT_WORDS and total > _SHORT_MAX_TOTAL:
        # Charged to the length check, whose points go below zero, so the checks still add up to the total.
        over = total - _SHORT_MAX_TOTAL
        checks = tuple(replace(c, points=c.points - over) if c.id == "length" else c for c in checks)
        total = _SHORT_MAX_TOTAL
    return Score(total, checks)


def _contact(text: str) -> Check:
    phone = any(10 <= sum(ch.isdigit() for ch in m.group()) <= 15 for m in _PHONE.finditer(text))
    if _EMAIL.search(text) or phone:
        return Check("contact", "Contact details", 10, 10, "An email or phone number is on it.")
    return Check("contact", "Contact details", 0, 10, "Add an email or phone number.")


def _sections(lines: list[str], parsed: ParsedResume) -> Check:
    found = {name: any(p.match(line) for line in lines) for name, p in _HEADINGS.items()}
    found["education"] = found["education"] or bool(parsed.education)
    found["experience"] = found["experience"] or bool(parsed.experience)
    weights = {"education": 7, "experience": 7, "skills": 6}
    points = sum(w for name, w in weights.items() if found[name])
    missing = [name for name in weights if not found[name]]
    detail = (
        "Education, experience and skills each have a section."
        if not missing
        else ("Add a section for " + " and ".join(missing) + ".")
    )
    return Check("sections", "Education, experience and skills sections", points, 20, detail)


def _skills(parsed: ParsedResume) -> Check:
    tied = sum(1 for s in parsed.skills if s.source != "user_statement")
    points = min(15, 15 * tied // 8)
    detail = f"{tied} skills tied to a line." + (
        "" if tied >= 8 else " Name the tools you used in your bullets."
    )
    return Check("skills", "Skills tied to lines", points, 15, detail)


def _numbers(bullets: list[str]) -> Check:
    measured = sum(1 for b in bullets if re.search(r"\d", _YEAR.sub("", b)))
    points = min(20, 20 * measured // 3)
    detail = f"{measured} of your points show a result with a number." + (
        "" if measured >= 3 else " Add counts, percentages or time saved."
    )
    return Check("numbers", "Results with numbers", points, 20, detail)


def _verbs(bullets: list[str]) -> Check:
    if not bullets:
        return Check("verbs", "Points start with an action", 0, 10, "Use bullet points for what you did.")
    strong = 0
    for b in bullets:
        first = re.sub(r"[^a-z]", "", b.split()[0].lower()) if b.split() else ""
        if first not in _WEAK_STARTS and (
            first in _STRONG_IRREGULAR or (len(first) > 3 and first.endswith("ed"))
        ):
            strong += 1
    share = strong / len(bullets)
    points = 10 if share >= 0.6 else round(10 * share / 0.6)
    detail = f"{strong} of {len(bullets)} points start with an action verb." + (
        "" if points == 10 else " Start with what you did: built, led, reduced."
    )
    return Check("verbs", "Points start with an action", points, 10, detail)


def _dates(lines: list[str]) -> Check:
    roles: list[str] = []
    in_experience = False
    for line in lines:
        if not line:
            continue
        if _ANY_HEADING.match(line):
            in_experience = bool(_HEADINGS["experience"].match(line))
            continue
        # A role line is short and does not end like a sentence; longer prose describes the role.
        if in_experience and not _BULLET.match(line) and len(line) <= 90 and not line.endswith("."):
            roles.append(line)
    if not roles:
        return Check("dates", "Dates on every role", 0, 10, "No roles found under an experience heading.")
    dated = sum(1 for r in roles if _YEAR.search(r) or _MONTH.search(r))
    points = 10 * dated // len(roles)
    detail = f"{dated} of {len(roles)} roles have dates." + (
        "" if dated == len(roles) else " Add when each role ran."
    )
    return Check("dates", "Dates on every role", points, 10, detail)


def _length(text: str) -> Check:
    words = len(text.split())
    if 250 <= words <= 900:
        points, detail = 10, f"{words} words: a good length for one page."
    elif _SHORT_WORDS <= words < 250 or 900 < words <= 1200:
        points, detail = (
            5,
            f"{words} words." + (" Add more about what you did." if words < 250 else " Trim to one page."),
        )
    else:
        points, detail = (
            0,
            f"{words} words." + (" Too short to show your work." if words < _SHORT_WORDS else " Too long."),
        )
    return Check("length", "Length", points, 10, detail)


def _voice(text: str) -> Check:
    if _FIRST_PERSON.search(text):
        return Check("voice", "No first person", 0, 5, 'Drop "I" and "my": start each point with the action.')
    return Check("voice", "No first person", 5, 5, 'No "I" or "my".')
