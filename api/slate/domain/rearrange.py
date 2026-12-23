"""Rearrange a resume for one job without changing a word of it.

The resume's own lines are kept and only their order changes, so the job's skills come first:
the skills section moves up under the name with the job's skills at the front of its lists,
sections that use those skills come before sections that do not, bullets that name them lead
their entry, and in sections other than work history and education, entries that use them come
first. Work history and education keep their order, because readers expect dates in sequence.

Nothing is added or dropped. A skills list line is the one line whose inside changes: its items
are reordered, each item kept exactly as written.
"""

import re
from collections.abc import Sequence
from dataclasses import dataclass

from slate.domain.resume import ParsedResume, find_skills
from slate.domain.skills import skills_in_order

_SKILLS = re.compile(
    r"^(?:key skills|technical skills|core skills|professional skills|skills|competencies)"
    r"(?:\s*[:：]\s*|\s*$)(.*)$",
    re.I,
)
_KNOWN_HEADING = re.compile(
    r"^(?:education|experience|work experience|employment|employment history|professional experience|"
    r"projects|personal projects|academic projects|qualifications|certifications|achievements|awards|"
    r"interests(?:/hobbies)?|hobbies|referees|references|availability|career objective|objective|"
    r"summary|profile|leadership roles|leadership|activities|extracurricular activities|"
    r"publications|languages|volunteering)\s*(?:[:：]\s*)?$",
    re.I,
)
# Sections read as a timeline: their entries keep the order the person gave them.
_TIMELINE = re.compile(r"experience|employment|education|qualifications", re.I)
_BULLET = re.compile(r"^[•*\-–▪◦●]\s+")
_SEPARATOR = re.compile(r"\s*([,;|•])\s*")


@dataclass(frozen=True)
class Section:
    """A heading (None for the lines above the first heading) and the lines under it, stripped."""

    heading: str | None
    lines: tuple[str, ...]


def _is_heading(line: str) -> bool:
    if _SKILLS.match(line) or _KNOWN_HEADING.match(line):
        return True
    # A short line in capitals with no digits, like "PROJECTS & ACHIEVEMENTS".
    letters = [c for c in line if c.isalpha()]
    return (
        len(line.split()) <= 4
        and len(letters) >= 3
        and all(c.isupper() for c in letters)
        and not any(c.isdigit() for c in line)
        and not _BULLET.match(line)
    )


def sections(text: str) -> list[Section]:
    out: list[Section] = []
    heading: str | None = None
    body: list[str] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if _is_heading(line):
            if heading is not None or body:
                out.append(Section(heading, tuple(body)))
            heading, body = line, []
        else:
            body.append(line)
    if heading is not None or body:
        out.append(Section(heading, tuple(body)))
    return out


def focus_skills(parsed: ParsedResume, job_text: str) -> list[str]:
    """The resume's skills that the job names, in the order the job names them."""
    have = set(parsed.skill_names)
    return [skill for skill in skills_in_order(job_text) if skill in have]


def _score(text: str, focus: set[str]) -> int:
    return len(focus.intersection(find_skills(text)))


def _reorder_list(line: str, focus: Sequence[str]) -> str:
    """A skills list line with the focus skills at the front, each item kept exactly as written."""
    match = _SKILLS.match(line)
    prefix, body = (line[: match.start(1)], match.group(1)) if match else ("", line)
    parts = _SEPARATOR.split(body)
    if len(parts) < 3:
        return line
    items, separators = parts[0::2], parts[1::2]
    if len(set(separators)) != 1 or any(not item for item in items):
        return line
    rank = {skill: n for n, skill in enumerate(focus)}

    def key(item: str) -> int:
        found = [rank[s] for s in find_skills(item) if s in rank]
        return min(found) if found else len(rank)

    joiner = separators[0] + " " if separators[0] in ",;" else f" {separators[0]} "
    return prefix + joiner.join(sorted(items, key=key))


def _entries(lines: Sequence[str]) -> list[list[str]]:
    """A line with the bullets under it. Lines with no bullets each make their own entry."""
    entries: list[list[str]] = []
    for line in lines:
        if _BULLET.match(line) and entries:
            entries[-1].append(line)
        else:
            entries.append([line])
    return entries


def _arrange(section: Section, focus: Sequence[str]) -> list[str]:
    wanted = set(focus)
    heading = section.heading or ""
    if _SKILLS.match(heading):
        body = sorted(section.lines, key=lambda line: -_score(line, wanted))
        head = [_reorder_list(heading, focus)] if section.heading else []
        return head + [_reorder_list(line, focus) for line in body]
    entries = [
        [entry[0], *sorted(entry[1:], key=lambda line: -_score(line, wanted))]
        for entry in _entries(section.lines)
    ]
    if section.heading and not _TIMELINE.search(heading):
        entries.sort(key=lambda entry: -sum(_score(line, wanted) for line in entry))
    head = [section.heading] if section.heading else []
    return head + [line for entry in entries for line in entry]


def rearrange(text: str, focus: Sequence[str]) -> str:
    """The resume's lines in a new order for these focus skills, sections apart by a blank line."""
    found = sections(text)
    if not focus or not found:
        return "\n".join(line for s in found for line in ([s.heading] if s.heading else []) + list(s.lines))
    wanted = set(focus)
    top = [found[0]] if found[0].heading is None else []
    rest = found[len(top) :]
    skills = [s for s in rest if s.heading and _SKILLS.match(s.heading)]
    others = [s for s in rest if s not in skills]
    others.sort(key=lambda s: 0 if any(_score(line, wanted) for line in s.lines) else 1)
    blocks = [_arrange(s, focus) for s in top + skills + others]
    return "\n\n".join("\n".join(block) for block in blocks)
