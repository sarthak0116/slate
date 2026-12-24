"""Resume text and PDF parsing.

A conservative, deterministic parser. It extracts literal candidates for review, never
verified facts, and leaves ambiguous text out of the structured fields.
"""

import hashlib
import io
import re
import unicodedata
from dataclasses import dataclass
from typing import Literal

from pypdf import PdfReader

from slate.domain.errors import DomainError
from slate.domain.skills import SkillEvidence, UncertainSkill, extract_skills, find_known_skills
from slate.domain.text import is_storable

MAX_PDF_BYTES = 5_000_000
MAX_PDF_PAGES = 20
MAX_RESUME_CHARS = 200_000
MIN_RESUME_CHARS = 20
MAX_PREVIEW_LINES = 12
MAX_PREVIEW_LINE_CHARS = 240


class ResumeError(DomainError):
    pass


@dataclass(frozen=True)
class Education:
    degree: str
    institute: str
    year: int | None


@dataclass(frozen=True)
class Experience:
    title: str
    org: str
    months: int | None


@dataclass(frozen=True)
class SectionPreview:
    """Literal lines under a recognized heading, for the user to review. Not structured or verified."""

    status: Literal["source_section_needs_review", "not_recognized"]
    source_lines: tuple[str, ...]


@dataclass(frozen=True)
class ParsedResume:
    name: str | None
    skills: tuple[SkillEvidence, ...]
    uncertain_skills: tuple[UncertainSkill, ...]
    education: tuple[Education, ...]
    experience: tuple[Experience, ...]
    education_preview: SectionPreview
    experience_preview: SectionPreview
    source_sha256: str

    @property
    def skill_names(self) -> tuple[str, ...]:
        return tuple(e.skill for e in self.skills)


_DOCUMENT_TITLES = {"resume", "résumé", "curriculum vitae", "cv", "bio-data", "biodata"}
_EDUCATION_HEADINGS = {
    "education",
    "qualifications",
    "academic background",
    "formation",
    "educación",
    "ausbildung",
    "शिक्षा",
    "教育",
}
_EXPERIENCE_HEADINGS = {
    "experience",
    "work experience",
    "employment",
    "employment history",
    "professional experience",
    "expérience",
    "experiencia",
    "berufserfahrung",
    "अनुभव",
    "工作经历",
}
_SKILLS_HEADINGS = {
    "skills",
    "key skills",
    "technical skills",
    "compétences",
    "habilidades",
    "fähigkeiten",
    "कौशल",
    "技能",
}
# Headings that end the name search: the name must come before the first section.
_NAME_STOPS = (
    _EDUCATION_HEADINGS
    | _EXPERIENCE_HEADINGS
    | _SKILLS_HEADINGS
    | {"summary", "profile", "career objective", "objective"}
)
# Sections that can mention degrees and job titles without describing the candidate's history.
_NON_HISTORY_SECTIONS = _SKILLS_HEADINGS | {
    "career objective",
    "objective",
    "career goals",
    "learning goals",
    "job requirements",
    "required qualifications",
    "example",
    "example experience",
    "instructions",
    "tips",
    "competencies",
    "core competencies",
    "projects",
    "personal projects",
    "academic projects",
    "references",
    "referees",
    "interests",
    "hobbies",
    "interests/hobbies",
}
_PREVIEW_STOPS = (
    _EDUCATION_HEADINGS
    | _EXPERIENCE_HEADINGS
    | {
        "skills",
        "key skills",
        "technical skills",
        "projects",
        "referees",
        "references",
        "leadership roles",
        "interests",
        "interests/hobbies",
        "availability",
    }
)
_QUALIFICATION_UNCERTAIN = re.compile(
    r"\b(?:no|not|never|without|lack|lacking|unfamiliar|cannot|seeking|aspir(?:e|es|ing)|"
    r"want(?:s)? to|wish(?:es)? to|plan(?:s|ning)? to|hop(?:e|es|ing) to|"
    r"interested in|learning|learn|exploring|instruction|example|prospective)\b"
    r"|n['’]t\b",
    re.I,
)
_DEGREE = re.compile(r"(?<![a-z])(b\.?tech|m\.?tech|bca|mca|b\.?sc|m\.?sc|bachelor|master)(?![a-z])", re.I)
_JOB_TITLE = re.compile(r"(intern|developer|analyst|engineer)\b", re.I)
_JOB_SEPARATOR = re.compile(r"at|,|-", re.I)
_JOB_ORG = re.compile(r" *([A-Za-z0-9 &.]+)")
_JOB_MONTHS = re.compile(r"\((\d{1,4}) *months?\)", re.I)
_TIP = re.compile(r"\(\s*tip\s*:", re.I)


def parse_text(text: str) -> ParsedResume:
    """Parse plain resume text into literal candidates for the user to review."""
    if len(text.strip()) < MIN_RESUME_CHARS:
        raise ResumeError("resume_too_short", "Resume text is empty or too short to parse.")
    if len(text) > MAX_RESUME_CHARS:
        raise ResumeError("resume_too_long", "Resume text is too long (200,000 characters max).")
    if not is_storable(text):
        raise ResumeError("resume_unreadable", "Resume text contains characters that are not valid text.")
    source = text.encode("utf-8")
    clean = strip_template_tips(text)
    lines = [line.strip() for line in clean.splitlines() if line.strip()]
    if not lines:
        raise ResumeError("resume_too_short", "No resume content remains after removing template tips.")
    skills, uncertain = extract_skills(clean)
    education, experience = _history(clean)
    return ParsedResume(
        name=_name_candidate(lines),
        skills=tuple(skills),
        uncertain_skills=tuple(uncertain),
        education=education,
        experience=experience,
        education_preview=_preview(clean, _EDUCATION_HEADINGS),
        experience_preview=_preview(clean, _EXPERIENCE_HEADINGS),
        source_sha256=hashlib.sha256(source).hexdigest(),
    )


def find_skills(text: str) -> list[str]:
    """Canonical names of every catalog skill mentioned, including negated ones.

    Shared with claim checking, so it does not strip template tips: a draft cannot hide
    a skill from the claim gate by wrapping it in '(Tip: ...)'.
    """
    return [e.skill for e in find_known_skills(text)]


def qualification_lines(text: str) -> list[str]:
    """Literal lines eligible as degree or work-history evidence. Not proof of either."""
    lines: list[str] = []
    excluded = False
    for raw in strip_template_tips(text).splitlines():
        line = raw.strip()
        label = line.casefold().rstrip(":：")
        if label.startswith("user-provided skill statements"):
            excluded = True
            continue
        if re.split(r"[:：]", label, maxsplit=1)[0].strip() in _NON_HISTORY_SECTIONS:
            excluded = True
            continue
        if label in _EDUCATION_HEADINGS or label in _EXPERIENCE_HEADINGS:
            excluded = False
            continue
        # A degree or job title in a denial, goal or example is not history.
        if excluded or _QUALIFICATION_UNCERTAIN.search(line):
            continue
        lines.append(line)
    return lines


def total_experience_months(parsed: ParsedResume) -> int:
    """Sum of the stated durations; entries without a duration count as zero."""
    return sum(e.months or 0 for e in parsed.experience)


def strip_template_tips(text: str) -> str:
    """Remove explicit '(Tip: ...)' notes, including nested parentheses and line wraps.

    An unclosed note is kept, so it cannot swallow the sections after it.
    """
    pos, chunks = 0, []
    while match := _TIP.search(text, pos):
        depth, end = 1, match.end()
        while end < len(text) and depth:
            if text[end] == "(":
                depth += 1
            elif text[end] == ")":
                depth -= 1
            end += 1
        if depth:
            break
        chunks += [text[pos : match.start()], "\n"]
        pos = end
    chunks.append(text[pos:])
    return "".join(chunks)


def extract_pdf_text(data: bytes) -> str:
    """Selectable text from PDF bytes. Scanned, encrypted, broken or oversized files raise ResumeError.

    Synchronous and CPU-bound: call it from a worker thread, not the event loop.
    """
    if not data:
        raise ResumeError("resume_unreadable", "The uploaded file is empty.")
    if len(data) > MAX_PDF_BYTES:
        raise ResumeError("pdf_too_large", "PDF is larger than 5 MB.")
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise ResumeError(
                "pdf_encrypted", "That PDF is password-protected, so export it without one and retry."
            )
        if len(reader.pages) > MAX_PDF_PAGES:
            raise ResumeError(
                "pdf_too_many_pages", "PDF has too many pages (20 max), so export only your resume."
            )
        chunks, total = [], 0
        for page in reader.pages:
            chunk = page.extract_text() or ""
            total += len(chunk) + 1
            if total > MAX_RESUME_CHARS:
                raise ResumeError("resume_too_long", "PDF text is too long (200,000 characters max).")
            chunks.append(chunk)
    except ResumeError:
        raise
    except Exception as exc:
        raise ResumeError("resume_unreadable", "Could not read that file as a PDF.") from exc
    # Some fonts give null characters for letters they do not name. Postgres cannot store them.
    text = "\n".join(chunks).replace("\x00", "")
    if len(text.strip()) < MIN_RESUME_CHARS:
        raise ResumeError(
            "pdf_no_text", "No selectable text found in that PDF, and scanned images are not supported."
        )
    return text


def _name_candidate(lines: list[str]) -> str | None:
    """A bounded header heuristic, never identity verification.

    Skips document titles and contact lines, then takes the first content line only if it
    looks like a name. It never scans past a section heading hunting for a plausible name.
    """
    for line in lines[:8]:
        label = line.casefold().rstrip(":：")
        if label in _DOCUMENT_TITLES:
            continue
        if (
            "@" in line
            or re.match(r"^(?:e-?mail|phone|mobile|tel|contact|https?://|www\.)\b", line, re.I)
            or re.fullmatch(r"[+()\d\s.-]{7,}", line)
        ):
            continue
        if label in _NAME_STOPS:
            return None
        line = re.sub(r"^(?:name|full name)\s*[:：]\s*", "", line, flags=re.I)
        # Names can be one word or contain apostrophes and hyphens. Reject digits and
        # contact syntax, not non-Latin letters.
        if (
            1 <= len(line.split()) <= 5
            and len(line) <= 100
            and all(unicodedata.category(c)[0] in {"L", "M"} or c in " '-’." for c in line)
            and any(c.isalpha() for c in line)
        ):
            return line
        return None
    return None


def _history(text: str) -> tuple[tuple[Education, ...], tuple[Experience, ...]]:
    education: list[Education] = []
    experience: list[Experience] = []
    for line in qualification_lines(text):
        degree = _DEGREE.search(line)
        if degree:
            year = re.search(r"(20\d\d)", line)
            institute = line.split(",", 1)[1].strip().rstrip(".") if "," in line else ""
            education.append(
                Education(
                    degree=degree.group(1).upper(),
                    institute=institute,
                    year=int(year.group(1)) if year else None,
                )
            )
        job = _job(line)
        if job and not re.search(r"b\.?tech|bachelor", line, re.I):
            experience.append(job)
    return tuple(education), tuple(experience)


def _job(line: str) -> Experience | None:
    """A job title, then the first "at", "," or "-" followed only by an organisation name and an
    optional "(N months)". A scan, not one regex, so a long line cannot backtrack quadratically."""
    line = " ".join(line.split())
    title = _JOB_TITLE.search(line)
    if not title:
        return None
    barrier = -1
    for separator in _JOB_SEPARATOR.finditer(line, title.end()):
        # Every separator inside an organisation run that already failed ends at the same place.
        if separator.end() <= barrier:
            continue
        org = _JOB_ORG.match(line, separator.end())
        if not org:
            continue
        barrier = org.end()
        months = _JOB_MONTHS.match(line, barrier)
        if barrier == len(line) or months:
            return Experience(
                title=title.group(1).title(),
                org=org.group(1).strip(),
                months=int(months.group(1)) if months else None,
            )
    return None


def _preview(text: str, headings: set[str]) -> SectionPreview:
    lines: list[str] = []
    found, active = False, False
    for raw in text.splitlines():
        line = raw.strip()
        label = line.casefold().rstrip(":：")
        if label in headings:
            found = active = True
        elif label in _PREVIEW_STOPS:
            active = False
        elif active and line and len(lines) < MAX_PREVIEW_LINES:
            lines.append(line[:MAX_PREVIEW_LINE_CHARS])
    return SectionPreview("source_section_needs_review" if found else "not_recognized", tuple(lines))
