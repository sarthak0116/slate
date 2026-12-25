"""Known-skill catalog and skill evidence.

Literal phrase matching, not a semantic assessment. Evidence shows where a skill is
mentioned; it is not proof of proficiency or a verified claim.
"""

import re
import unicodedata
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from functools import lru_cache
from itertools import groupby
from operator import itemgetter
from typing import Literal

SkillSource = Literal["known_phrase", "skills_list", "user_statement", "model_quote"]
ReviewStatus = Literal["not_reviewed", "user_confirmed", "self_reported"]

# Canonical skill -> spelling variants. Never equate broad subjects with tools
# (maths is not statistics, business is not SQL).
KNOWN_SKILLS: dict[str, tuple[str, ...]] = {
    "python": (),
    "sql": (),
    "excel": ("microsoft excel",),
    "statistics": (),
    "fastapi": (),
    "postgresql": ("postgres",),
    "git": (),
    "javascript": (),
    "react": ("react.js", "reactjs"),
    "typescript": (),
    "html": ("html5",),
    "css": ("css3",),
    "node.js": ("nodejs", "node js"),
    "angular": ("angularjs",),
    "django": (),
    "flask": (),
    "spring boot": ("springboot",),
    "mongodb": ("mongo db",),
    "mysql": (),
    "redis": (),
    "kafka": (),
    "kubernetes": ("k8s",),
    "linux": (),
    "go": ("golang",),
    "c": ("c programming", "c language", "embedded c", "c/c++", "c, c++"),
    "c#": (),
    "r": ("r programming", "rstudio", "python/r", "r/python"),
    "kotlin": (),
    "power bi": ("powerbi",),
    "machine learning": (),
    "tensorflow": (),
    "pandas": (),
    "numpy": (),
    "azure": (),
    "google cloud": ("gcp",),
    "selenium": (),
    "pytorch": (),
    "tableau": (),
    "java": (),
    "c++": (),
    "docker": (),
    "aws": ("amazon web services",),
    "figma": (),
    "communication": ("communications", "communication skills"),
    "customer service": ("customer support", "served customers"),
    "cash handling": ("handled cash", "cash register"),
    "numeracy": ("numeracy skills",),
    "teamwork": ("team work", "work as part of a team", "working as part of a team"),
    "organisation": ("organization", "organisational skills", "organizational skills"),
    "problem solving": ("solve problems", "solving problems"),
    "responsibility": ("take responsibility",),
    "coaching": ("assistant coach",),
    "leadership": (),
}

# Skills that are also everyday words or letters: these patterns replace the plain name, so "excel at",
# "react quickly" and "ready to go" are not skills. Aliases still match as written. Each starts with the
# name itself and then looks back at what stands before it, for the reason _phrase_pattern gives.
_AMBIGUOUS = {
    "excel": r"excel(?<!you excel)(?<!will excel)(?<!can excel)(?<!who excel)(?<!ability to excel)"
    r"(?<!strive to excel)(?<!want to excel)(?<!opportunity to excel)(?! (?:at|in|as|when|within|under)\b)",
    "react": r"react(?<!quickly react)(?<!you react)(?! (?:to|quickly|swiftly|promptly|calmly|fast)\b)",
    "go": r"go(?<!to go)(?<!the go)(?<!a go)(?<!s go)(?<!-go)"
    r"(?=\s*(?:[,/;|)]|$)| (?:programming|developer)\b)",
    "c": r"c(?:(?<=java, c)|(?<=python, c)|(?<=c\+\+, c)|(?<=^c))(?=\s*(?:[,;|)]|$))",
    "r": r"r(?:(?<=python, r)|(?<=python or r)|(?<=python and r)|(?<=sql, r)|(?<=^r))"
    r"(?=\s*(?:[,;|).]|$)| (?:and|or) )",
}

# Nearly every listing names some of these, so they say little about which role fits. The same list is
# in web/src/lib/roles.ts.
SOFT_SKILLS = frozenset(
    {"communication", "teamwork", "organisation", "problem solving", "responsibility", "leadership"}
)

MAX_LISTED_SKILLS = 64
UNCERTAIN_REASON = "Negative, aspirational or instructional context; not counted without review."
PLAIN_BLOCK_REASON = (
    "Unbulleted skills-section text may be a list or wrapped prose; not counted without review."
)


@dataclass(frozen=True)
class SkillEvidence:
    skill: str
    source: SkillSource
    evidence: str
    review_status: ReviewStatus = "not_reviewed"


@dataclass(frozen=True)
class UncertainSkill:
    skill: str
    source: SkillSource
    evidence: str
    reason: str


_DASHES = re.compile(r"[‐-―]")


def normalize(text: str) -> str:
    """Case-folded text with every whitespace run (line wraps, nonbreaking spaces) as one space."""
    if text.isascii():  # nothing to compose and no long dashes
        return " ".join(text.lower().split())
    text = unicodedata.normalize("NFKC", text).casefold()
    return " ".join(_DASHES.sub("-", text).split())


@lru_cache(maxsize=4096)
def listed_key(skill: str) -> str:
    """`normalize` for a skill a listing names. Listings share a small set of names, so the answers are
    kept. Never for a person's own words: those must not stay in memory."""
    return normalize(skill)


def _phrase_pattern(phrase: str) -> re.Pattern[str]:
    """The phrase as whole words. The check before it runs after its first word is found, because a
    pattern that starts with plain text is searched for several times faster."""
    first, *rest = (re.escape(word) for word in phrase.split(" "))
    return re.compile(r"[\s-]+".join([rf"{first}(?<![\w+#]{first})", *rest]) + r"(?![\w+#])")


def _name_pattern(skill: str) -> re.Pattern[str]:
    if skill in _AMBIGUOUS:
        return re.compile(_AMBIGUOUS[skill] + rf"(?<![\w+#]{skill})(?![\w+#])")
    return _phrase_pattern(skill)


# A run of the characters that the patterns treat as part of a word.
_WORD = re.compile(r"[\w+#]+")


def _catalog_by_word() -> dict[str, list[tuple[str, int, re.Pattern[str]]]]:
    """Every catalog pattern as (skill, its place among the skill's patterns, pattern), under the longest
    word of its phrase. A text without that word cannot match the pattern, so it need not be run."""
    out: dict[str, list[tuple[str, int, re.Pattern[str]]]] = {}
    for skill, aliases in KNOWN_SKILLS.items():
        for place, phrase in enumerate((skill, *aliases)):
            pattern = _phrase_pattern(phrase) if place else _name_pattern(skill)
            out.setdefault(max(_WORD.findall(phrase), key=len), []).append((skill, place, pattern))
    return out


_CATALOG = _catalog_by_word()


def _possible(low: str) -> Iterator[tuple[str, list[re.Pattern[str]]]]:
    """The skills whose words are in the normalized text, by name, each with the patterns to run."""
    entries = sorted(entry for word in _CATALOG.keys() & _WORD.findall(low) for entry in _CATALOG[word])
    for skill, group in groupby(entries, key=itemgetter(0)):
        yield skill, [pattern for _, _, pattern in group]


def find_known_skills(text: str) -> list[SkillEvidence]:
    """Every catalog skill mentioned anywhere in the text, with one matched phrase each, unfiltered."""
    low = normalize(text)
    found = []
    for skill, patterns in _possible(low):
        for pattern in patterns:
            match = pattern.search(low)
            if match:
                found.append(SkillEvidence(skill, "known_phrase", match.group(0)))
                break
    return found


def skills_in_order(text: str) -> list[str]:
    """Canonical names of every catalog skill in the text, in the order the text first mentions them."""
    low = normalize(text)
    first: dict[str, int] = {}
    for skill, patterns in _possible(low):
        starts = [m.start() for p in patterns if (m := p.search(low))]
        if starts:
            first[skill] = min(starts)
    return sorted(first, key=lambda skill: first[skill])


def canonical_skill(phrase: str) -> str | None:
    """Canonical name of one short skill phrase, or None when it buries a known skill in other words."""
    value = normalize(phrase)
    for skill, patterns in _possible(value):
        if any(p.fullmatch(value) for p in patterns):
            return skill
    return None if find_known_skills(value) else value


def evidence_lines(text: str, evidence: Sequence[str]) -> list[int | None]:
    """For each evidence phrase, the 0-based index into text.split("\\n") of the first line that
    holds it as a whole phrase, or None. A phrase that wrapped across lines is located by its
    first line. The text is the stored source, so a phrase inside a template tip can match too."""
    lines = [normalize(line) for line in text.split("\n")]
    found: list[int | None] = []
    for phrase in evidence:
        first = normalize(phrase.split("\n")[0])
        pattern = _phrase_pattern(first) if first else None
        found.append(next((i for i, line in enumerate(lines) if pattern and pattern.search(line)), None))
    return found


# Explicit section labels, not a promise of language understanding. Inline items need a colon, so
# "Skills I want to learn:" is not a skills heading.
_SKILL_HEADING = re.compile(
    r"^(?:key skills|technical skills|core skills|professional skills|skills|"
    r"competencies|compétences|habilidades|fähigkeiten|技能|कौशल)(?:\s*[:：]\s*|\s*$)(.*)$",
    re.I,
)
_SECTION_HEADING = re.compile(
    r"^(?:education|experience|work experience|employment|projects|qualifications|"
    r"certifications|interests(?:/hobbies)?|referees|references|availability|"
    r"career objective|summary|leadership roles|formation|expérience|educación|"
    r"experiencia|ausbildung|berufserfahrung|教育|工作经历|शिक्षा|अनुभव)\s*(?:[:：]\s*)?$",
    re.I,
)
_BULLET = re.compile(r"^[•*\-–]\s+")
_LIST_SEPARATOR = re.compile(r"[,;|•]")
_SENTENCE_WORD = re.compile(r"\b(?:I|my|when|through|demonstrated|seeking|proven)\b", re.I)
_PROSE_WORD = re.compile(
    r"\b(?:I|my|when|through|demonstrated|seeking|proven|and|the|with|from|since|of)\b", re.I
)


def skills_section_lines(text: str) -> set[int]:
    """0-based indexes (into text.splitlines()) of the lines that belong to a skills list: the heading
    line and the items under it. A skill seen only on these lines is listed, not shown in use."""
    out: set[int] = set()
    active = inline = wraps = False
    for index, raw in enumerate(text.splitlines()):
        line = raw.strip()
        if not line:
            active = False
            continue
        heading = _SKILL_HEADING.fullmatch(line)
        if heading:
            active = True
            content = heading.group(1)
            inline = bool(content.strip())
            wraps = content.rstrip().endswith((",", ";", "|"))
            out.add(index)
            continue
        if _SECTION_HEADING.fullmatch(line) or not active or line.endswith((":", "：")):
            active = False
            continue
        if inline and not wraps and not _BULLET.match(line):
            active = False
            continue
        wraps = line.rstrip().endswith((",", ";", "|"))
        out.add(index)
    return out


def _listed_skills(text: str) -> list[SkillEvidence]:
    """Short items under a recognized skills heading, inline or bulleted. No inference from prose."""
    out: list[SkillEvidence] = []
    seen: set[str] = set()
    active = False
    # An inline list ("Skills: a, b") ends with its line unless that line ends in a separator.
    inline = wraps = False
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            active = False
            continue
        heading = _SKILL_HEADING.fullmatch(line)
        if heading:
            active = True
            content = heading.group(1)
            inline = bool(content.strip())
            wraps = content.rstrip().endswith((",", ";", "|"))
        elif _SECTION_HEADING.fullmatch(line):
            active = False
            continue
        elif active:
            # An unknown heading ends the section rather than consuming its text.
            if line.endswith((":", "：")):
                active = False
                continue
            if inline and not wraps and not _BULLET.match(line):
                active = False
                continue
            wraps = line.rstrip().endswith((",", ";", "|"))
            # Wrapped narrative continuation lines are not standalone list items.
            if not _BULLET.match(line) and not _LIST_SEPARATOR.search(line):
                continue
            content = re.sub(r"^[•*\-–]\s*", "", line)
        else:
            continue
        for part in _LIST_SEPARATOR.split(content):
            phrase = part.strip().strip(".")
            if not phrase or len(phrase) > 70 or len(phrase.split()) > 5:
                continue
            # Reject sentence-like claims, dates, contact values and labels.
            if any(c in phrase for c in "@:/<>\\") or _SENTENCE_WORD.search(phrase):
                continue
            if not any(c.isalpha() for c in phrase):
                continue
            # A known skill only counts here when the item is exactly that skill.
            skill = canonical_skill(phrase)
            if skill is None:
                continue
            if skill not in seen:
                out.append(SkillEvidence(skill, "skills_list", phrase))
                seen.add(skill)
            if len(out) >= MAX_LISTED_SKILLS:
                return out
    return out


def _plain_block_candidates(text: str) -> list[UncertainSkill]:
    """An unbulleted skills block (at least two short lines) is shown for review, never counted.

    PDF extraction can drop bullets, but short lines can also be wrapped prose.
    """
    pending: list[str] = []
    out: list[UncertainSkill] = []

    def flush() -> None:
        if len(pending) >= 2:
            for phrase in pending:
                if not find_known_skills(phrase):
                    out.append(UncertainSkill(normalize(phrase), "skills_list", phrase, PLAIN_BLOCK_REASON))
        pending.clear()

    active = False
    for raw in text.splitlines():
        line = raw.strip()
        heading = _SKILL_HEADING.fullmatch(line)
        if heading:
            flush()
            active = not heading.group(1)
            continue
        if not active:
            continue
        if not line or _SECTION_HEADING.fullmatch(line) or line.endswith((":", "：")):
            flush()
            active = False
            continue
        if (
            _BULLET.match(line)
            or _LIST_SEPARATOR.search(line)
            or len(line) > 70
            or len(line.split()) > 5
            or any(c in line for c in "@:/<>\\.?!")
            or _PROSE_WORD.search(line)
        ):
            flush()
            active = False
            continue
        if any(c.isalpha() for c in line):
            pending.append(line)
        if len(pending) >= MAX_LISTED_SKILLS:
            flush()
            active = False
    flush()
    return out[:MAX_LISTED_SKILLS]


# Searched only in case-folded text, so it needs no IGNORECASE (which makes it about twice as slow).
_UNCERTAIN = re.compile(
    r"\b(?:no|not|never|without|lack|lacking|unfamiliar|cannot|want(?:s)? to learn|"
    r"wish(?:es)? to learn|plan(?:s|ning)? to|learning|learn|seeking|exploring|studying|"
    r"aspir(?:e|es|ing)|interested in|hop(?:e|es|ing) to|instruction)\b|n['’]t\b"
)
_INSTRUCTION_HEADING = re.compile(
    r"^(?:required skills|desired skills|skills to learn|learning goals|"
    r"example skills|job requirements|instructions|tips)\s*[:：]?\s*(.*)$",
    re.I,
)


def is_uncertain_phrase(text: str) -> bool:
    """True when the text holds a negated, aspirational or instructional word (the parser's own test)."""
    return bool(_UNCERTAIN.search(normalize(text)))


def _review_text(text: str) -> str:
    """Normalized text that keeps line breaks and tags lines inside instruction sections.

    A heading such as "Currently learning:" also tags the block under it, up to the next heading
    or blank line. The tag is a word _UNCERTAIN matches, so no tagged mention is counted."""
    instruction, aspiration, lines = False, False, []
    for raw in text.splitlines():
        line = raw.strip()
        heading = bool(_SKILL_HEADING.fullmatch(line) or _SECTION_HEADING.fullmatch(line))
        if _INSTRUCTION_HEADING.fullmatch(line):
            instruction = True
        elif heading:
            instruction = False
        if not line or heading or line.endswith((":", "：")):
            aspiration = line.endswith((":", "：")) and bool(_UNCERTAIN.search(normalize(line)))
        lines.append(("instruction: " if instruction or aspiration else "") + line)
    low = unicodedata.normalize("NFKC", "\n".join(lines)).casefold()
    low = re.sub(r"[‐-―]", "-", low)
    return re.sub(r"[^\S\n]+", " ", low)


_CONTEXT_CHARS = 300


def _context(low: str, start: int, end: int) -> str:
    """The clause around a match, bounded by line breaks, sentence punctuation and a window of
    _CONTEXT_CHARS on each side, so one long line cannot make every match scan the whole text."""
    low_bound, high_bound = max(0, start - _CONTEXT_CHARS), end + _CONTEXT_CHARS
    begin = max(low_bound, *(low.rfind(c, low_bound, start) + 1 for c in "\n.!?;"))
    ends = [i for i in (low.find(c, end, high_bound) for c in "\n.!?;") if i >= 0]
    return low[begin : min(ends, default=high_bound)]


def extract_skills(text: str) -> tuple[list[SkillEvidence], list[UncertainSkill]]:
    """Split skill mentions into counted skills and uncertain ones, both sorted by skill.

    A mention in a negated, aspirational or instructional clause is uncertain. A plain
    mention elsewhere still counts. These context flags are conservative, not a guarantee.
    """
    low = _review_text(text)
    accepted: dict[str, SkillEvidence] = {}
    flagged: dict[str, UncertainSkill] = {}

    def is_uncertain(match: re.Match[str]) -> bool:
        return bool(_UNCERTAIN.search(_context(low, match.start(), match.end())))

    def flag(e: SkillEvidence) -> None:
        flagged.setdefault(e.skill, UncertainSkill(e.skill, e.source, e.evidence, UNCERTAIN_REASON))

    for skill, patterns in _possible(low):
        for pattern in patterns:
            for match in pattern.finditer(low):
                if skill in accepted:
                    break  # later mentions cannot change an accepted skill
                e = SkillEvidence(skill, "known_phrase", match.group(0))
                if is_uncertain(match):
                    flag(e)
                else:
                    accepted.setdefault(skill, e)
    for e in _listed_skills(text):
        if e.skill in accepted:
            continue
        pattern = _phrase_pattern(normalize(e.evidence))
        if any(not is_uncertain(m) for m in pattern.finditer(low)):
            accepted[e.skill] = e
        else:
            flag(e)
    for u in _plain_block_candidates(text):
        flagged.setdefault(u.skill, u)
    skills = [accepted[k] for k in sorted(accepted)]
    uncertain = [flagged[k] for k in sorted(flagged) if k not in accepted]
    return skills, uncertain
