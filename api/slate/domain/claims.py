"""Rule-based claim checks on draft text against one resume version. Fail closed.

Violation codes: skill_not_on_resume, experience_exceeds_resume, percentage_not_in_source,
gpa_not_in_source, degree_not_in_source. `line` is the matched text, `detail` the skill,
duration, number or degree at fault. A pass means "no rule-detectable unsupported claim",
never "verified true".
"""

import re

from slate.domain.grounding import Violation
from slate.domain.resume import ParsedResume, qualification_lines, total_experience_months
from slate.domain.skills import find_known_skills, normalize

HONEST_LIMITS = (
    "These checks are rule-based. They cannot catch paraphrase, qualifier inflation on a real skill "
    '(such as "advanced Excel" when the resume says "Excel"), invented employers or projects in '
    "free text, skills outside the known catalog, degrees outside the known list, or percentages "
    "and grades written as words. Approving a draft is your own check, not a fact check by Slate."
)

_NUMBER_WORDS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
    "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "fifteen": 15, "eighteen": 18, "twenty": 20,
}  # fmt: skip
_DURATION = re.compile(
    r"(?<![\w.])(\d+(?:\.\d+)?|" + "|".join(_NUMBER_WORDS) + r")[\s-]*\+?[\s-]*(years?|yrs?|months?)(?![a-z])"
)
_PERCENT = re.compile(r"(?<![\w.])(\d+(?:\.\d+)?)\s*(?:%|percent\b)")
_GPA_AFTER = re.compile(r"\bc?gpa\b[^0-9]{0,12}?(?<![\w.])(\d+(?:\.\d+)?)(?!\.?\d)")
_GPA_BEFORE = re.compile(r"(?<![\w.])(\d+(?:\.\d+)?)(?:\s*/\s*\d+(?:\.\d+)?)?\s*c?gpa\b")
# Canonical degree -> pattern. Dots and spaces inside an abbreviation are optional.
_DEGREES = {
    "b.tech": r"b\.?\s?tech",
    "m.tech": r"m\.?\s?tech",
    "mba": r"m\.?b\.?a",
    "phd": r"ph\.?\s?d",
    "bca": r"b\.?c\.?a",
    "mca": r"m\.?c\.?a",
    "b.sc": r"b\.?\s?sc",
    "m.sc": r"m\.?\s?sc",
    "bachelor": r"bachelor",
    "master": r"master",
}
_DEGREE_PATTERNS = {d: re.compile(r"(?<![a-z.])" + p + r"(?![a-z])") for d, p in _DEGREES.items()}


def _whole_number(number: str) -> str:
    """A pattern for this exact number: "3" does not match inside "3.5", "13" or "A3"."""
    return r"(?<![\w.])" + re.escape(number) + r"(?!\.?\d)"


def check_claims(text: str, source_text: str, parsed: ParsedResume) -> list[Violation]:
    """Violations in `text` against one resume version: its source text and parsed skills.

    Skills on the version count whatever their review status, including self-reported ones.
    A negated mention ("no SQL") still fails, because the checks do not read context.
    """
    low, src = normalize(text), normalize(source_text)
    violations: list[Violation] = []
    have = set(parsed.skill_names)
    for e in find_known_skills(text):
        if e.skill not in have:
            violations.append(Violation("skill_not_on_resume", e.evidence, e.skill))
    months_on_resume = total_experience_months(parsed)
    for match in _DURATION.finditer(low):
        number, unit = match.groups()
        amount = _NUMBER_WORDS[number] if number in _NUMBER_WORDS else float(number)
        months = amount * (12 if unit.startswith("y") else 1)
        if months > months_on_resume:
            violations.append(Violation("experience_exceeds_resume", match.group(0), f"{number} {unit}"))
    for match in _PERCENT.finditer(low):
        number = match.group(1)
        if not re.search(_whole_number(number) + r"\s*(?:%|percent\b)", src):
            violations.append(Violation("percentage_not_in_source", match.group(0), f"{number}%"))
    for match in (*_GPA_AFTER.finditer(low), *_GPA_BEFORE.finditer(low)):
        number = match.group(1)
        if not re.search(_whole_number(number), src):
            violations.append(Violation("gpa_not_in_source", match.group(0), number))
    degree_source = normalize("\n".join(qualification_lines(source_text)))
    for degree, pattern in _DEGREE_PATTERNS.items():
        found = pattern.search(low)
        if found and not pattern.search(degree_source):
            violations.append(Violation("degree_not_in_source", found.group(0), degree))
    return violations
