"""Draft generation in four modes. Every draft starts unapproved; see approvals.py for the gate.

Every draft is bound to the exact resume version and target it came from: their ids and
SHA-256 hashes are stored on the draft and re-checked by check_draft at generate, edit,
approve and export. Target text stays out of template and source-preserving drafts, so it is
never presented as a fact about the candidate; it appears only in the labelled export section.
"""

import hashlib
import json
import re
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, replace
from typing import Literal

from slate.domain.claims import check_claims
from slate.domain.errors import DomainError
from slate.domain.grounding import (
    Violation,
    build_grounded_prompt,
    check_grounding,
    source_blocks,
)
from slate.domain.rearrange import focus_skills, rearrange
from slate.domain.resume import ParsedResume, find_skills
from slate.llm.client import LLMClient, LLMUnavailable

Mode = Literal["template", "source_preserving", "ai", "rearranged"]

ADDENDUM_BEGIN = (
    "-----BEGIN USER-PROVIDED SKILL STATEMENTS "
    "(self-reported, not extracted from the resume, not independently verified)-----"
)
ADDENDUM_END = "-----END USER-PROVIDED SKILL STATEMENTS-----"


class DraftError(DomainError):
    """A draft failure. `violations` lists the failed checks when code is checks_failed."""

    def __init__(self, code: str, message: str, violations: Sequence[Violation] = ()) -> None:
        super().__init__(code, message)
        self.violations = tuple(violations)


@dataclass(frozen=True)
class ResumeVersion:
    id: uuid.UUID
    source_text: str
    parsed: ParsedResume


@dataclass(frozen=True)
class TargetContext:
    """The pasted target a draft is for. Context only, never applicant evidence."""

    id: uuid.UUID
    title: str
    organization: str
    raw_text: str
    raw_sha256: str
    # A user-pasted target, or a job listing the caller wrapped as a target. Only the export label differs.
    kind: Literal["pasted_target", "job_listing"] = "pasted_target"


@dataclass(frozen=True)
class Draft:
    id: uuid.UUID
    parent_id: uuid.UUID | None
    resume_id: uuid.UUID
    target_id: uuid.UUID
    mode: Mode
    tailored_resume: str
    cover_note: str
    content_sha256: str
    source_sha256: str
    target_sha256: str
    ai_generated: bool
    claims_checked: tuple[str, ...]
    skill_gaps: tuple[str, ...]
    violations: tuple[Violation, ...]
    requires_approval: bool = True


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8", "surrogatepass")).hexdigest()


def content_sha256(tailored_resume: str, cover_note: str) -> str:
    """The hash an approval binds to. JSON keeps the two fields unambiguous."""
    return _sha256(json.dumps([tailored_resume, cover_note]))


def preserved_block(resume: ResumeVersion) -> str:
    """The original source byte-exact, then a labelled addendum of the version's self-reported skills."""
    added = [e.skill for e in resume.parsed.skills if e.source == "user_statement"]
    if not added:
        return resume.source_text
    return f"{resume.source_text}\n\n{ADDENDUM_BEGIN}\nSkills: {', '.join(added)}\n{ADDENDUM_END}"


def preserved_block_unchanged(tailored_resume: str, resume: ResumeVersion) -> bool:
    """True when the content still starts with the exact preserved block. Text may follow it."""
    return tailored_resume.startswith(preserved_block(resume))


def _job_text(target: TargetContext) -> str:
    return "\n".join(part for part in (target.title, target.organization, target.raw_text) if part)


def _blocks(resume: ResumeVersion, target: TargetContext) -> dict[str, str]:
    return source_blocks(preserved_block(resume), _job_text(target))


def check_draft(draft: Draft, resume: ResumeVersion, target: TargetContext) -> tuple[Violation, ...]:
    """Every check for this draft's mode, on its exact stored content. Empty means it may be approved.

    Binding failures (source_changed, target_changed, content_hash_mismatch, preserved_block_changed)
    have an empty line and detail.
    """
    bound: list[Violation] = []
    source_hash = _sha256(resume.source_text)
    if draft.resume_id != resume.id or not draft.source_sha256 == resume.parsed.source_sha256 == source_hash:
        bound.append(Violation("source_changed", "", ""))
    target_hash = _sha256(target.raw_text)
    if draft.target_id != target.id or not draft.target_sha256 == target.raw_sha256 == target_hash:
        bound.append(Violation("target_changed", "", ""))
    if content_sha256(draft.tailored_resume, draft.cover_note) != draft.content_sha256:
        bound.append(Violation("content_hash_mismatch", "", ""))
    if bound:
        return tuple(bound)
    body = draft.tailored_resume
    if draft.mode == "source_preserving":
        if not preserved_block_unchanged(body, resume):
            return (Violation("preserved_block_changed", "", ""),)
        # Only the byte-exact original is exempt. The addendum, anything after it and the
        # cover note go through the normal checks.
        body = body[len(resume.source_text) :]
    if draft.mode == "rearranged":
        # A line copied word for word from the resume makes no new claim. Every other line (a
        # reordered skills list, a reworded or typed line) is checked.
        own = {line.strip() for line in resume.source_text.splitlines()}
        body = "\n".join(line for line in body.splitlines() if line.strip() not in own)
    found = check_claims(f"{body}\n{draft.cover_note}", resume.source_text, resume.parsed)
    if draft.mode == "ai":
        blocks = _blocks(resume, target)
        found += check_grounding(draft.tailored_resume, blocks, section="resume")
        found += check_grounding(draft.cover_note, blocks, section="cover_note")
    return tuple(found)


def raise_if_failed(violations: Sequence[Violation]) -> None:
    if violations:
        summary = ", ".join(f"{v.code} ({v.detail})" if v.detail else v.code for v in violations[:5])
        raise DraftError("checks_failed", f"Draft failed {len(violations)} check(s): {summary}.", violations)


def new_version(
    base: Draft,
    tailored_resume: str,
    cover_note: str,
    resume: ResumeVersion,
    target: TargetContext,
    parent_id: uuid.UUID | None,
) -> Draft:
    """A new draft id holding this content, with every check re-run. Never carries an approval."""
    have = set(resume.parsed.skill_names)
    draft = replace(
        base,
        id=uuid.uuid4(),
        parent_id=parent_id,
        tailored_resume=tailored_resume,
        cover_note=cover_note,
        content_sha256=content_sha256(tailored_resume, cover_note),
        claims_checked=tuple(s for s in find_skills(f"{tailored_resume}\n{cover_note}") if s in have),
        violations=(),
    )
    return replace(draft, violations=check_draft(draft, resume, target))


def _create(
    mode: Mode, tailored_resume: str, cover_note: str, resume: ResumeVersion, target: TargetContext
) -> Draft:
    have = set(resume.parsed.skill_names)
    base = Draft(
        id=uuid.uuid4(),
        parent_id=None,
        resume_id=resume.id,
        target_id=target.id,
        mode=mode,
        tailored_resume="",
        cover_note="",
        content_sha256="",
        source_sha256=resume.parsed.source_sha256,
        target_sha256=target.raw_sha256,
        ai_generated=mode == "ai",
        claims_checked=(),
        skill_gaps=tuple(s for s in find_skills(_job_text(target)) if s not in have),
        violations=(),
    )
    return new_version(base, tailored_resume, cover_note, resume, target, None)


def template_draft(resume: ResumeVersion, target: TargetContext) -> Draft:
    """Deterministic draft from the parsed fields plus matched skills. Raises if any check fails."""
    parsed = resume.parsed
    wanted = set(find_skills(_job_text(target)))
    matched = [s for s in parsed.skill_names if s in wanted]
    other = [s for s in parsed.skill_names if s not in wanted]
    lines = [parsed.name] if parsed.name else []
    if matched:
        lines.append("Relevant skills: " + ", ".join(matched))
    if other:
        lines.append("Other skills: " + ", ".join(other))
    for job in parsed.experience:
        lines.append(
            f"Experience: {job.title}, {job.org}" + (f" ({job.months} months)" if job.months else "")
        )
    for school in parsed.education:
        lines.append(f"Education: {school.degree}" + (f" ({school.year})" if school.year else ""))
    note = "Hello, I am applying for this role."
    if matched:
        note += f" My resume lists {', '.join(matched)}, which the role description mentions."
    note += " I would be glad to share more about my background."
    draft = _create("template", "\n".join(lines), note, resume, target)
    raise_if_failed(draft.violations)
    return draft


def job_focus(resume: ResumeVersion, target: TargetContext) -> list[str]:
    """The resume's skills that the job names, in the job's order: what a draft puts first."""
    return focus_skills(resume.parsed, _job_text(target))


def rearranged_draft(resume: ResumeVersion, target: TargetContext) -> Draft:
    """The resume's own lines reordered so the job's skills come first. Raises if any check fails."""
    focus = job_focus(resume, target)
    note = "Hello, I am applying for this role."
    if focus:
        names = _display_names(resume, focus)
        listed = names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"
        note += f" My resume lists {listed}, which the role description mentions."
    note += " I would be glad to share more about my background."
    draft = _create("rearranged", rearrange(resume.source_text, focus), note, resume, target)
    raise_if_failed(draft.violations)
    return draft


def _display_names(resume: ResumeVersion, skills: Sequence[str]) -> list[str]:
    """Each skill as the resume writes it ("SQL", not the catalog's "sql")."""
    evidence = {e.skill: e.evidence for e in resume.parsed.skills}
    names = []
    for skill in skills:
        phrase = evidence.get(skill, skill)
        pattern = r"(?<!\w)" + re.escape(phrase).replace(r"\ ", r"\s+") + r"(?!\w)"
        match = re.search(pattern, resume.source_text, re.I)
        names.append(match.group(0) if match else phrase)
    return names


def source_preserving_draft(resume: ResumeVersion, target: TargetContext) -> Draft:
    """The original resume byte-exact plus a labelled self-reported addendum. Raises if any check fails."""
    note = "Hello, I would like to apply for this role. My resume is included exactly as written."
    if preserved_block(resume) != resume.source_text:
        note += " Skills I added myself are listed separately and labelled as my own statements."
    draft = _create("source_preserving", preserved_block(resume), note, resume, target)
    raise_if_failed(draft.violations)
    return draft


def ai_draft(resume: ResumeVersion, target: TargetContext, llm: LLMClient) -> Draft:
    """A grounded model draft, returned with its violations: saved, but not approvable until fixed.

    Raises ai_unavailable when the model fails or replies without the two text fields, so the
    caller can offer template mode.
    """
    prompt = build_grounded_prompt(_blocks(resume, target))
    try:
        reply = llm.generate_json(prompt)
    except LLMUnavailable:
        raise DraftError("ai_unavailable", "AI drafting is unavailable, so use a template draft.") from None
    tailored, note = reply.get("resume"), reply.get("coverNote")
    if not isinstance(tailored, str) or not isinstance(note, str):
        raise DraftError("ai_unavailable", "The AI reply was not usable, so use a template draft.")
    return _create("ai", tailored, note, resume, target)
