import hashlib
import uuid
from dataclasses import replace

import pytest

from slate.domain.drafts import (
    ADDENDUM_BEGIN,
    ADDENDUM_END,
    DraftError,
    ResumeVersion,
    TargetContext,
    ai_draft,
    check_draft,
    content_sha256,
    preserved_block_unchanged,
    source_preserving_draft,
    template_draft,
)
from slate.domain.resume import Education, parse_text
from slate.domain.review import apply_skill_review
from slate.llm.client import FakeLLM, LLMUnavailable

SOURCE = (
    "Asha Verma\n"
    "B.Tech Computer Science, IIITM Gwalior, 2027\n"
    "Intern at ExampleCo (3 months)\n"
    "Skills: Python, Git, Excel\n"
)
RAW = "We want Python and SQL."


def version(source: str = SOURCE) -> ResumeVersion:
    return ResumeVersion(uuid.uuid4(), source, parse_text(source))


def target(raw: str = RAW) -> TargetContext:
    return TargetContext(
        uuid.uuid4(), "Data Analyst", "ExampleCo", raw, hashlib.sha256(raw.encode()).hexdigest()
    )


CLEAN_REPLY: dict[str, object] = {
    "resume": (
        "Asha Verma [S1]\nB.Tech Computer Science, IIITM Gwalior, 2027 [S2]\n"
        "Intern at ExampleCo (3 months) [S3]\nSkills: Python, Git, Excel [S4]"
    ),
    "coverNote": (
        "I am applying for the Data Analyst role at ExampleCo [J]\n"
        "I used Python and Git during my internship [S3][S4]"
    ),
}


def codes(draft_violations: object) -> set[str]:
    assert isinstance(draft_violations, tuple)
    return {v.code for v in draft_violations}


def test_template_draft_is_deterministic_and_unapproved() -> None:
    resume, job = version(), target()
    draft = template_draft(resume, job)
    assert draft.tailored_resume == (
        "Asha Verma\nRelevant skills: python\nOther skills: excel, git\n"
        "Experience: Intern, ExampleCo (3 months)\nEducation: B.TECH (2027)"
    )
    assert "applying" in draft.cover_note and "python" in draft.cover_note
    assert draft.mode == "template" and draft.ai_generated is False
    assert draft.requires_approval is True and draft.violations == ()
    assert draft.claims_checked == ("excel", "git", "python") and draft.skill_gaps == ("sql",)
    assert draft.content_sha256 == content_sha256(draft.tailored_resume, draft.cover_note)
    assert draft.source_sha256 == resume.parsed.source_sha256 and draft.target_sha256 == job.raw_sha256
    assert draft.resume_id == resume.id and draft.target_id == job.id and draft.parent_id is None
    again = template_draft(resume, job)
    assert again.id != draft.id
    assert (again.tailored_resume, again.cover_note) == (draft.tailored_resume, draft.cover_note)


def test_template_keeps_target_text_out_of_the_draft() -> None:
    draft = template_draft(version(), target("SQL Developer needed, 5 years of Java, MBA preferred."))
    assert "SQL" not in draft.tailored_resume + draft.cover_note
    assert draft.skill_gaps == ("java", "sql")


def test_template_that_fails_checks_is_not_created() -> None:
    resume = version()
    bad = replace(resume, parsed=replace(resume.parsed, education=(Education("MBA", "", None),)))
    with pytest.raises(DraftError) as err:
        template_draft(bad, target())
    assert err.value.code == "checks_failed"
    assert {v.code for v in err.value.violations} == {"degree_not_in_source"}


def test_template_refuses_a_resume_version_whose_text_does_not_match_its_hash() -> None:
    resume = version()
    with pytest.raises(DraftError) as err:
        template_draft(replace(resume, source_text=SOURCE + "MBA\n"), target())
    assert "source_changed" in {v.code for v in err.value.violations}


def test_source_preserving_keeps_original_byte_exact_with_labelled_addendum() -> None:
    source = SOURCE + "  trailing spaces and a tab\t\n"
    resume = version(source)
    reviewed = replace(
        resume, parsed=apply_skill_review(resume.parsed, ["python"], [], ["SQL", "Docker"], True)
    )
    draft = source_preserving_draft(reviewed, target())
    assert draft.tailored_resume.startswith(source)
    addendum = draft.tailored_resume[len(source) :]
    assert ADDENDUM_BEGIN in addendum and addendum.endswith(ADDENDUM_END)
    assert "self-reported" in addendum and "Skills: docker, sql" in addendum
    assert "python" not in addendum
    assert draft.mode == "source_preserving" and draft.violations == () and draft.requires_approval
    assert draft.source_sha256 == hashlib.sha256(source.encode()).hexdigest()
    assert draft.target_sha256 == hashlib.sha256(RAW.encode()).hexdigest()
    assert "SQL" not in draft.cover_note and "Data Analyst" not in draft.cover_note


def test_source_preserving_without_self_reported_skills_is_the_original_only() -> None:
    draft = source_preserving_draft(version(), target())
    assert draft.tailored_resume == SOURCE


def test_source_preserving_exempts_only_the_original_block_from_claim_checks() -> None:
    source = SOURCE + "No SQL experience yet. Planning to pursue an MBA.\n"
    resume, job = version(source), target()
    draft = source_preserving_draft(resume, job)
    assert draft.violations == ()
    edited = replace(draft, cover_note="I know SQL.", content_sha256=content_sha256(source, "I know SQL."))
    assert codes(check_draft(edited, resume, job)) == {"skill_not_on_resume"}


def test_source_preserving_raises_when_target_hash_does_not_match() -> None:
    job = replace(target(), raw_sha256="0" * 64)
    with pytest.raises(DraftError) as err:
        source_preserving_draft(version(), job)
    assert err.value.code == "checks_failed"
    assert {v.code for v in err.value.violations} == {"target_changed"}


def test_preserved_block_verifier() -> None:
    resume = version()
    draft = source_preserving_draft(resume, target())
    assert preserved_block_unchanged(draft.tailored_resume, resume)
    assert preserved_block_unchanged(draft.tailored_resume + "\nExtra note: Python.", resume)
    assert not preserved_block_unchanged(draft.tailored_resume.replace("3 months", "30 months"), resume)
    assert not preserved_block_unchanged(draft.tailored_resume[1:], resume)


def test_check_draft_flags_a_changed_preserved_block() -> None:
    resume, job = version(), target()
    draft = source_preserving_draft(resume, job)
    body = draft.tailored_resume.replace("Asha Verma", "Asha K. Verma")
    tampered = replace(draft, tailored_resume=body, content_sha256=content_sha256(body, draft.cover_note))
    assert codes(check_draft(tampered, resume, job)) == {"preserved_block_changed"}


def test_check_draft_flags_content_changed_behind_its_hash() -> None:
    resume, job = version(), target()
    draft = template_draft(resume, job)
    assert check_draft(draft, resume, job) == ()
    assert codes(check_draft(replace(draft, cover_note="Hello."), resume, job)) == {"content_hash_mismatch"}


def test_check_draft_flags_a_different_resume_or_target() -> None:
    resume, job = version(), target()
    draft = template_draft(resume, job)
    assert codes(check_draft(draft, version(), job)) == {"source_changed"}
    assert codes(check_draft(draft, resume, target())) == {"target_changed"}


def test_ai_draft_clean_reply_has_no_violations() -> None:
    llm = FakeLLM([CLEAN_REPLY])
    resume, job = version(), target()
    draft = ai_draft(resume, job, llm)
    assert draft.violations == ()
    assert draft.mode == "ai" and draft.ai_generated is True and draft.requires_approval is True
    assert draft.tailored_resume == CLEAN_REPLY["resume"] and draft.cover_note == CLEAN_REPLY["coverNote"]
    assert draft.skill_gaps == ("sql",)
    prompt = llm.prompts[0]
    assert "[S3] Intern at ExampleCo (3 months)" in prompt
    assert "[J] Data Analyst ExampleCo We want Python and SQL." in prompt


def test_ai_draft_with_unsupported_claims_is_returned_with_violations() -> None:
    reply: dict[str, object] = {
        "resume": "Asha Verma [S1]\nData Analyst at ExampleCo [J]\nSkills: Python, Git, SQL [S4]",
        "coverNote": "I improved efficiency by 40% at ExampleCo [S3]",
    }
    draft = ai_draft(version(), target(), FakeLLM([reply]))
    found = codes(draft.violations)
    assert {"job_cited_in_resume", "skill_not_on_resume", "percentage_not_in_source"} <= found
    assert "number_not_in_source" in found
    assert draft.requires_approval is True


def test_ai_draft_can_cite_self_reported_skills() -> None:
    resume = version()
    reviewed = replace(resume, parsed=apply_skill_review(resume.parsed, [], [], ["SQL"], True))
    reply: dict[str, object] = {"resume": "Asha Verma [S1]\nSkills: SQL [S6]", "coverNote": ""}
    llm = FakeLLM([reply])
    draft = ai_draft(reviewed, target(), llm)
    assert "[S6] Skills: sql" in llm.prompts[0]
    assert draft.violations == ()


def test_ai_unavailable_raises_so_the_caller_can_offer_template() -> None:
    with pytest.raises(DraftError) as err:
        ai_draft(version(), target(), FakeLLM([LLMUnavailable("timeout")]))
    assert err.value.code == "ai_unavailable"


@pytest.mark.parametrize("reply", [{}, {"resume": "x"}, {"resume": 1, "coverNote": "x"}])
def test_ai_unusable_reply_counts_as_unavailable(reply: dict[str, object]) -> None:
    with pytest.raises(DraftError) as err:
        ai_draft(version(), target(), FakeLLM([reply]))
    assert err.value.code == "ai_unavailable"
