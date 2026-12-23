"""User review of parsed skills. A self-report is not independent verification."""

from collections.abc import Sequence
from dataclasses import replace

from slate.domain.resume import ParsedResume, ResumeError
from slate.domain.skills import SkillEvidence, canonical_skill, normalize
from slate.domain.text import is_storable

MAX_REVIEW_SKILLS = 64


def apply_skill_review(
    parsed: ParsedResume,
    confirm: Sequence[str],
    remove: Sequence[str],
    add: Sequence[str],
    confirm_flag: bool,
) -> ParsedResume:
    """Return a new parsed version with the review applied. The input is never changed.

    Confirmed skills keep their document evidence. Added skills are user statements,
    never attributed to the document. Removing an uncertain skill dismisses it.
    """
    if confirm_flag is not True:
        raise ResumeError(
            "confirmation_required", "Confirm that these are your skill statements before saving."
        )
    if any(len(items) > MAX_REVIEW_SKILLS for items in (confirm, remove, add)):
        raise ResumeError("too_many_skills", "Choose at most 64 skills per list.")
    confirmed = {_skill_name(raw) for raw in confirm}
    removed = {_skill_name(raw) for raw in remove}
    added: dict[str, str] = {}
    for raw in add:
        added.setdefault(_skill_name(raw), raw.strip())
    if removed & (confirmed | added.keys()):
        raise ResumeError("conflicting_review", "A skill cannot be both removed and kept.")
    current = {e.skill: e for e in parsed.skills}
    uncertain = {u.skill for u in parsed.uncertain_skills}
    if (confirmed - current.keys()) or (removed - current.keys() - uncertain):
        raise ResumeError(
            "skill_not_on_resume", "Only skills on this resume version can be confirmed or removed."
        )

    skills: dict[str, SkillEvidence] = {}
    for skill, evidence in current.items():
        if skill in removed:
            continue
        if skill in confirmed or skill in added:
            evidence = replace(evidence, review_status="user_confirmed")
        skills[skill] = evidence
    for skill, phrase in added.items():
        skills.setdefault(skill, SkillEvidence(skill, "user_statement", phrase, "self_reported"))
    return replace(
        parsed,
        skills=tuple(skills[k] for k in sorted(skills)),
        uncertain_skills=tuple(
            u for u in parsed.uncertain_skills if u.skill not in removed and u.skill not in skills
        ),
    )


def _skill_name(raw: str) -> str:
    """Canonical name of one user-supplied skill phrase, or ResumeError if it is not one."""
    value = normalize(raw)
    marked = any(c in raw for c in "\n\r<>")
    if not value or len(value) > 70 or len(value.split()) > 5 or marked or not is_storable(raw):
        raise ResumeError("invalid_skill", "Use one short skill phrase per item, without markup or newlines.")
    skill = canonical_skill(value)
    if skill is None:
        raise ResumeError("invalid_skill", "Use the precise skill name, not a sentence containing a skill.")
    return skill
