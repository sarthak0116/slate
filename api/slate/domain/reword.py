"""Suggest new wording for one line of a draft, so it leads with the job's skills.

The model sees only that line and the skills to lead with. A suggestion is refused when it adds
a number or a name the line does not have, a skill the resume does not list, a word that inflates
the claim ("advanced", "expert"), or keeps too few of the line's own words (the grounding checks,
with the line as the only source). Words it does add, like "built" or "each week", are listed
so the person can see them before accepting: the checks cannot tell whether those are true.
"""

import re
from collections.abc import Sequence
from dataclasses import dataclass

from slate.domain.claims import check_claims
from slate.domain.drafts import DraftError, ResumeVersion
from slate.domain.grounding import STOP, check_grounding
from slate.domain.resume import find_skills
from slate.llm.client import LLMClient, LLMUnavailable

MAX_LINE_CHARS = 400
_BULLET = re.compile(r"^[•*\-–▪◦●]\s+")
_INFLATING = {
    "advanced", "expert", "expertise", "proficient", "proficiency", "extensive", "extensively",
    "strong", "deep", "senior", "mastery", "master", "exceptional", "outstanding", "highly",
    "significantly", "dramatically", "massively", "world-class", "lead", "led", "spearheaded",
}  # fmt: skip


@dataclass(frozen=True)
class Rewording:
    line: str
    suggestion: str
    # Content words in the suggestion that the line does not have, in order, each once.
    new_words: tuple[str, ...]


def _words(text: str) -> list[str]:
    return [w for w in re.findall(r"[a-z][a-z'-]*", text.lower()) if w not in STOP and len(w) >= 3]


def _prompt(line: str, lead: Sequence[str]) -> str:
    skills = ", ".join(lead) if lead else "the skills it names"
    return (
        "Rewrite ONE line from a resume so it leads with these skills, which the job asks for: "
        f"{skills}.\nHard rules:\n"
        "1. Use only the facts in the line. Never add numbers, tools, skills, employers, names, "
        "results, durations or how often something happened.\n"
        "2. Never add praise or level words such as advanced, expert, strong, extensive, "
        "led or spearheaded.\n"
        "3. You may reorder the line, choose a stronger plain past-tense verb, and drop filler. Start "
        "with that verb, in the active voice, and name the skill early. Never start with a label and a "
        'colon. For example "Helped the team with reports in Tableau" becomes '
        '"Built Tableau reports for the team".\n'
        "4. One line, no bullet, no Markdown, at most 30 words.\n"
        '5. Reply with a JSON object: {"line": "<the rewritten line>"}.\n\n'
        f"LINE: {line}"
    )


def require_line(line: str, draft_text: str) -> str:
    """The line, stripped, when it is one of the draft's lines. Checked before any model call."""
    line = line.strip()
    if not line or len(line) > MAX_LINE_CHARS or line not in (raw.strip() for raw in draft_text.splitlines()):
        raise DraftError("line_not_in_draft", "That line is not in this draft.")
    return line


def suggest_rewording(
    line: str, draft_text: str, resume: ResumeVersion, focus: Sequence[str], llm: LLMClient
) -> Rewording:
    """A checked suggestion for `line`, which must be one of the draft's lines. Raises DraftError:
    line_not_in_draft, ai_unavailable (try again later) or rewording_unsafe (keep the line)."""
    line = require_line(line, draft_text)
    bullet = _BULLET.match(line)
    body = line[bullet.end() :] if bullet else line
    named = find_skills(body)
    lead = [s for s in focus if s in named] or list(focus)
    try:
        reply = llm.generate_json(_prompt(body, [_shown(resume, s) for s in lead]))
    except LLMUnavailable:
        raise DraftError("ai_unavailable", "Rewording is unavailable right now. Try again later.") from None
    text = reply.get("line")
    if not isinstance(text, str) or not " ".join(text.split()):
        raise DraftError("ai_unavailable", "The rewording was not usable. Try again later.")
    text = _BULLET.sub("", " ".join(text.split()))
    have = set(_words(body))
    inflating = [w for w in _words(text) if w in _INFLATING and w not in have]
    # A capital that only starts the sentence ("Built") is not a name; "SQL" or "Excel" keep theirs.
    checked = text[0].lower() + text[1:] if re.match(r"[A-Z][a-z]", text) else text
    problems = check_grounding(f"{checked} [S1]", {"S1": body}, section="resume")
    problems += check_claims(text, resume.source_text, resume.parsed)
    if inflating or problems:
        raise DraftError("rewording_unsafe", "The suggested wording added something your line does not say.")
    new = [w for w in _words(text) if not any(o.startswith(w[:4]) or w.startswith(o[:4]) for o in have)]
    return Rewording(line, (bullet.group(0) if bullet else "") + text, tuple(dict.fromkeys(new)))


def _shown(resume: ResumeVersion, skill: str) -> str:
    """The skill as the resume writes it, for the prompt."""
    for e in resume.parsed.skills:
        if e.skill == skill:
            match = re.search(re.escape(e.evidence), resume.source_text, re.I)
            return match.group(0) if match else e.evidence
    return skill
