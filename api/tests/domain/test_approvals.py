import hashlib
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from slate.domain.approvals import ApprovalEvent, decide, draft_status, edit_draft, export_text
from slate.domain.drafts import (
    Draft,
    DraftError,
    ResumeVersion,
    TargetContext,
    ai_draft,
    content_sha256,
    source_preserving_draft,
    template_draft,
)
from slate.domain.resume import parse_text
from slate.domain.review import apply_skill_review
from slate.llm.client import FakeLLM

SOURCE = (
    "Asha Verma\n"
    "B.Tech Computer Science, IIITM Gwalior, 2027\n"
    "Intern at ExampleCo (3 months)\n"
    "Skills: Python, Git, Excel\n"
)
RAW = "We want Python and SQL."
USER = uuid.uuid4()
T0 = datetime(2026, 12, 9, 10, 0, tzinfo=UTC)


def at(minutes: int) -> datetime:
    return T0 + timedelta(minutes=minutes)


RESUME = ResumeVersion(uuid.uuid4(), SOURCE, parse_text(SOURCE))
TARGET = TargetContext(
    uuid.uuid4(), "Data Analyst", "ExampleCo", RAW, hashlib.sha256(RAW.encode()).hexdigest()
)
CTX: dict[str, Any] = {"resume": RESUME, "target": TARGET}


def approve(draft: Draft, events: list[ApprovalEvent], minute: int = 1) -> list[ApprovalEvent]:
    return [*events, decide(draft, events, "approve", USER, at(minute), **CTX)]


def edit(
    parent: Draft, events: list[ApprovalEvent], cover_note: str, minute: int = 2
) -> tuple[Draft, list[ApprovalEvent]]:
    child, cleared = edit_draft(
        parent,
        events,
        tailored_resume=parent.tailored_resume,
        cover_note=cover_note,
        user_id=USER,
        now=at(minute),
        **CTX,
    )
    return child, [*events, cleared] if cleared else events


@contextmanager
def raises(code: str) -> Iterator[None]:
    with pytest.raises(DraftError) as err:
        yield
    assert err.value.code == code


def bad_ai_draft() -> Draft:
    reply: dict[str, object] = {"resume": "Asha Verma [S1]\nSkills: SQL [S4]", "coverNote": ""}
    return ai_draft(RESUME, TARGET, FakeLLM([reply]))


def test_new_draft_is_a_draft_until_approved() -> None:
    draft = template_draft(RESUME, TARGET)
    assert draft_status([], draft) == "draft"
    events = approve(draft, [])
    assert events[0] == ApprovalEvent(draft.id, USER, "approve", draft.content_sha256, at(1))
    assert draft_status(events, draft) == "approved"


def test_events_for_other_drafts_do_not_count() -> None:
    draft, other = template_draft(RESUME, TARGET), template_draft(RESUME, TARGET)
    assert draft_status(approve(other, []), draft) == "draft"


def test_approval_counts_only_for_the_current_content_hash() -> None:
    draft = template_draft(RESUME, TARGET)
    events = approve(draft, [])
    changed = replace(
        draft, cover_note="Hello.", content_sha256=content_sha256(draft.tailored_resume, "Hello.")
    )
    assert draft_status(events, changed) == "draft"
    # A stale stored hash does not help either: the hash is recomputed from the content.
    assert draft_status(events, replace(draft, cover_note="Hello.")) == "draft"


def test_rejected_is_terminal() -> None:
    draft = template_draft(RESUME, TARGET)
    events = [decide(draft, [], "reject", USER, at(1), **CTX)]
    assert draft_status(events, draft) == "rejected"
    for decision in ("approve", "reject"):
        with raises("draft_rejected"):
            decide(draft, events, decision, USER, at(2), **CTX)  # type: ignore[arg-type]
    with raises("not_approved"):
        export_text(draft, events, RESUME, TARGET)


def test_rejected_stays_rejected_even_after_an_earlier_approval() -> None:
    draft = template_draft(RESUME, TARGET)
    events = approve(draft, [])
    events.append(decide(draft, events, "reject", USER, at(2), **CTX))
    assert draft_status(events, draft) == "rejected"


def test_unknown_decision_is_refused() -> None:
    draft = template_draft(RESUME, TARGET)
    for decision in ("clear", "maybe"):
        with raises("invalid_decision"):
            decide(draft, [], decision, USER, at(1), **CTX)  # type: ignore[arg-type]


def test_draft_with_violations_cannot_be_approved_but_can_be_rejected() -> None:
    draft = bad_ai_draft()
    assert draft.violations
    with raises("checks_failed"):
        decide(draft, [], "approve", USER, at(1), **CTX)
    assert decide(draft, [], "reject", USER, at(1), **CTX).decision == "reject"


def test_approve_reruns_checks_on_the_exact_stored_content() -> None:
    """Content changed behind the service's back, hash and all, still cannot be approved."""
    draft = template_draft(RESUME, TARGET)
    note = "Expert in SQL."
    tampered = replace(draft, cover_note=note, content_sha256=content_sha256(draft.tailored_resume, note))
    assert tampered.violations == ()
    with raises("checks_failed"):
        decide(tampered, [], "approve", USER, at(1), **CTX)


def test_approve_refuses_a_draft_whose_resume_or_target_changed() -> None:
    draft = template_draft(RESUME, TARGET)
    other_target = replace(TARGET, raw_text="We want Java.")
    with raises("checks_failed"):
        decide(draft, [], "approve", USER, at(1), resume=RESUME, target=other_target)


def test_edit_creates_a_new_unapproved_draft_with_checks_rerun() -> None:
    parent = template_draft(RESUME, TARGET)
    events = approve(parent, [])
    child, events = edit(parent, events, "I use Python and Git.")
    assert child.id != parent.id and child.parent_id == parent.id
    assert child.cover_note == "I use Python and Git."
    assert child.content_sha256 == content_sha256(child.tailored_resume, child.cover_note)
    assert child.mode == parent.mode and child.violations == ()
    assert draft_status(events, child) == "draft"


def test_editing_invalidates_approval() -> None:
    parent = template_draft(RESUME, TARGET)
    other = template_draft(RESUME, TARGET)
    events = approve(other, approve(parent, []))
    child, events = edit(parent, events, "I use Python.")
    cleared = events[-1]
    assert (cleared.draft_id, cleared.decision, cleared.at) == (parent.id, "clear", at(2))
    assert draft_status(events, parent) == "draft"
    assert draft_status(events, child) == "draft"
    assert draft_status(events, other) == "approved"
    # Re-approval applies to the exact version decided, never to its child.
    events = approve(parent, events, minute=3)
    assert draft_status(events, parent) == "approved" and draft_status(events, child) == "draft"
    events = approve(child, events, minute=4)
    assert draft_status(events, child) == "approved"


def test_edit_of_unapproved_parent_records_no_event() -> None:
    parent = template_draft(RESUME, TARGET)
    _, cleared = edit_draft(
        parent, [], tailored_resume=parent.tailored_resume, cover_note="Hi.", user_id=USER, now=at(1), **CTX
    )
    assert cleared is None


def test_failed_edit_raises_and_keeps_the_parent_approval() -> None:
    parent = template_draft(RESUME, TARGET)
    events = approve(parent, [])
    with raises("checks_failed"):
        edit(parent, events, "I have 10 years of Java.")
    assert draft_status(events, parent) == "approved"


def test_edit_of_rejected_parent_creates_a_draft_and_parent_stays_rejected() -> None:
    parent = template_draft(RESUME, TARGET)
    events = [decide(parent, [], "reject", USER, at(1), **CTX)]
    child, events = edit(parent, events, "I use Python.")
    assert draft_status(events, parent) == "rejected" and draft_status(events, child) == "draft"


def test_ai_edit_is_saved_with_violations_and_a_fixed_edit_can_be_approved() -> None:
    parent = bad_ai_draft()
    still_bad, _ = edit(parent, [], "Python [S4]")
    assert still_bad.violations and still_bad.parent_id == parent.id
    fixed, _ = edit_draft(
        still_bad,
        [],
        tailored_resume="Asha Verma [S1]\nSkills: Python, Git, Excel [S4]",
        cover_note="I used Python during my internship [S3][S4]",
        user_id=USER,
        now=at(3),
        **CTX,
    )
    assert fixed.violations == () and fixed.ai_generated
    assert draft_status(approve(fixed, [], minute=4), fixed) == "approved"


def test_editing_the_preserved_block_is_refused() -> None:
    reviewed = replace(RESUME, parsed=apply_skill_review(RESUME.parsed, [], [], ["SQL"], True))
    ctx: dict[str, Any] = {"resume": reviewed, "target": TARGET, "user_id": USER, "now": at(1)}
    parent = source_preserving_draft(reviewed, TARGET)
    for body in (
        parent.tailored_resume.replace("3 months", "30 months"),
        parent.tailored_resume.replace("Skills: sql", "Skills: sql, docker"),
    ):
        with raises("preserved_block_changed"):
            edit_draft(parent, [], tailored_resume=body, cover_note=parent.cover_note, **ctx)
    appended, _ = edit_draft(
        parent, [], tailored_resume=parent.tailored_resume + "\nNote: Python.", cover_note="Hi.", **ctx
    )
    assert appended.violations == ()
    with raises("checks_failed"):
        edit_draft(parent, [], tailored_resume=parent.tailored_resume + "\nJava.", cover_note="Hi.", **ctx)


def test_export_text_of_an_approved_draft() -> None:
    reviewed = replace(RESUME, parsed=apply_skill_review(RESUME.parsed, ["python"], [], ["SQL"], True))
    draft = source_preserving_draft(reviewed, TARGET)
    events = [decide(draft, [], "approve", USER, at(1), resume=reviewed, target=TARGET)]
    text = export_text(draft, events, reviewed, TARGET)
    assert text.startswith("Slate application draft, not a full original CV\n")
    for expected in (
        f"Draft id: {draft.id}",
        f"Resume source id: {reviewed.id}",
        f"Target id: {TARGET.id}",
        f"Resume source SHA-256: {reviewed.parsed.source_sha256}",
        "python: known_phrase (user_confirmed)",
        "sql: user_statement (self_reported)",
        draft.tailored_resume,
        draft.cover_note,
        "Title: Data Analyst",
        "Organization: ExampleCo",
        f"Target SHA-256: {TARGET.raw_sha256}",
    ):
        assert expected in text
    resume_at, target_at = text.index(draft.tailored_resume), text.index("PASTED TARGET CONTEXT")
    assert resume_at < target_at and "not applicant evidence" in text[target_at:].splitlines()[0]
    assert text.rstrip().endswith(RAW)


PASTED_HEADING = "PASTED TARGET CONTEXT (user-pasted, not verified, not applicant evidence)"
LISTING_HEADING = "JOB LISTING CONTEXT (sample listing, not applicant evidence)"


@pytest.mark.parametrize(
    ("kind", "heading", "other", "raw_label"),
    [
        ("pasted_target", PASTED_HEADING, LISTING_HEADING, "Raw pasted text:"),
        ("job_listing", LISTING_HEADING, PASTED_HEADING, "Listing text:"),
    ],
)
def test_export_heading_names_the_kind_of_context(
    kind: str, heading: str, other: str, raw_label: str
) -> None:
    target = replace(TARGET, kind=kind)
    draft = template_draft(RESUME, target)
    events = [decide(draft, [], "approve", USER, at(1), resume=RESUME, target=target)]
    lines = export_text(draft, events, RESUME, target).splitlines()
    assert heading in lines
    assert other not in lines
    assert raw_label in lines
    assert ("Raw pasted text:" in lines) == (kind == "pasted_target")


def test_target_context_defaults_to_a_pasted_target() -> None:
    assert TARGET.kind == "pasted_target"


def test_export_bypass_attempts_raise() -> None:
    draft = template_draft(RESUME, TARGET)
    with raises("not_approved"):
        export_text(draft, [], RESUME, TARGET)
    events = approve(draft, [])
    assert export_text(draft, events, RESUME, TARGET)
    child, events = edit(draft, events, "I use Python.")
    with raises("not_approved"):
        export_text(child, events, RESUME, TARGET)
    with raises("not_approved"):
        export_text(draft, events, RESUME, TARGET)


def test_export_of_an_approved_child_needs_the_childs_own_approval() -> None:
    draft = template_draft(RESUME, TARGET)
    child, events = edit(draft, approve(draft, []), "I use Python.")
    forged = [*events, ApprovalEvent(child.id, USER, "approve", draft.content_sha256, at(3))]
    with raises("not_approved"):
        export_text(child, forged, RESUME, TARGET)


def test_export_reruns_checks_on_the_exact_stored_version() -> None:
    draft = template_draft(RESUME, TARGET)
    note = "I have a PhD."
    tampered = replace(draft, cover_note=note, content_sha256=content_sha256(draft.tailored_resume, note))
    forged = [ApprovalEvent(draft.id, USER, "approve", tampered.content_sha256, at(1))]
    with raises("checks_failed"):
        export_text(tampered, forged, RESUME, TARGET)
    events = approve(draft, [])
    with raises("checks_failed"):
        export_text(draft, events, RESUME, replace(TARGET, raw_text="We want Java."))


def test_export_refuses_an_approved_ai_draft_with_stored_violations() -> None:
    draft = bad_ai_draft()
    forged = [ApprovalEvent(draft.id, USER, "approve", draft.content_sha256, at(1))]
    with raises("checks_failed"):
        export_text(draft, forged, RESUME, TARGET)
