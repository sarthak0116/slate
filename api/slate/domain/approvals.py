"""The approval gate: a pure function of a draft and its approval events. No storage here.

Events are append-only. An approval binds to the exact content hash it was given for, so any
change to the content leaves the draft unapproved. A reject is terminal. Editing creates a new
draft and clears the parent's approval with a "clear" event. Approve and export re-run every
check on the exact stored content.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from slate.domain.drafts import (
    Draft,
    DraftError,
    ResumeVersion,
    TargetContext,
    check_draft,
    content_sha256,
    new_version,
    preserved_block_unchanged,
    raise_if_failed,
)
from slate.domain.text import is_storable

Decision = Literal["approve", "reject", "clear"]
Status = Literal["draft", "approved", "rejected"]

EXPORT_LABEL = "Slate application draft, not a full original CV"
_CONTEXT_HEADINGS = {
    "pasted_target": "PASTED TARGET CONTEXT (user-pasted, not verified, not applicant evidence)",
    "job_listing": "JOB LISTING CONTEXT (sample listing, not applicant evidence)",
}


@dataclass(frozen=True)
class ApprovalEvent:
    """Who decided what, when, for which content. "clear" is recorded by edit_draft, never by decide."""

    draft_id: uuid.UUID
    user_id: uuid.UUID
    decision: Decision
    content_sha256: str
    at: datetime


def draft_status(events: Sequence[ApprovalEvent], draft: Draft) -> Status:
    """Rejected if any reject exists. Approved only if the latest approve or clear is an approve
    of the draft's current content hash, recomputed from the content itself."""
    mine = sorted((e for e in events if e.draft_id == draft.id), key=lambda e: e.at)
    if any(e.decision == "reject" for e in mine):
        return "rejected"
    if not mine:
        return "draft"
    latest = mine[-1]
    current = content_sha256(draft.tailored_resume, draft.cover_note)
    return "approved" if latest.decision == "approve" and latest.content_sha256 == current else "draft"


def _recheck(draft: Draft, resume: ResumeVersion, target: TargetContext) -> None:
    raise_if_failed((*draft.violations, *check_draft(draft, resume, target)))


def decide(
    draft: Draft,
    events: Sequence[ApprovalEvent],
    decision: Decision,
    user_id: uuid.UUID,
    now: datetime,
    *,
    resume: ResumeVersion,
    target: TargetContext,
) -> ApprovalEvent:
    """The event to record for this decision. Approving re-runs every check on the stored content."""
    if decision not in ("approve", "reject"):
        raise DraftError("invalid_decision", "Decision must be approve or reject.")
    if draft_status(events, draft) == "rejected":
        raise DraftError("draft_rejected", "A rejected draft cannot be decided again, so create a new draft.")
    if decision == "approve":
        _recheck(draft, resume, target)
    return ApprovalEvent(
        draft.id, user_id, decision, content_sha256(draft.tailored_resume, draft.cover_note), now
    )


def edit_draft(
    parent: Draft,
    events: Sequence[ApprovalEvent],
    *,
    tailored_resume: str,
    cover_note: str,
    resume: ResumeVersion,
    target: TargetContext,
    user_id: uuid.UUID,
    now: datetime,
) -> tuple[Draft, ApprovalEvent | None]:
    """A new draft holding the edited content, plus a "clear" event for an approved parent.

    Template and source-preserving edits that fail a check raise and create nothing. AI edits are
    returned with their violations, like AI drafts, so the user can keep fixing them. Editing the
    preserved block of a source-preserving draft is always refused.
    """
    if parent.mode == "source_preserving" and not preserved_block_unchanged(tailored_resume, resume):
        raise DraftError(
            "preserved_block_changed",
            "The original resume block cannot be edited here, so edit and re-parse the resume instead.",
        )
    if not is_storable(tailored_resume + cover_note):
        raise DraftError("draft_unreadable", "The draft contains characters that are not valid text.")
    child = new_version(parent, tailored_resume, cover_note, resume, target, parent.id)
    if parent.mode != "ai":
        raise_if_failed(child.violations)
    cleared = None
    if draft_status(events, parent) == "approved":
        parent_hash = content_sha256(parent.tailored_resume, parent.cover_note)
        cleared = ApprovalEvent(parent.id, user_id, "clear", parent_hash, now)
    return child, cleared


def export_text(
    draft: Draft, events: Sequence[ApprovalEvent], resume: ResumeVersion, target: TargetContext
) -> str:
    """Plain-text download of an approved draft, after re-running every check on the stored version."""
    if draft_status(events, draft) != "approved":
        raise DraftError("not_approved", "Only an approved draft can be exported.")
    _recheck(draft, resume, target)
    lines = [
        EXPORT_LABEL,
        f"Draft id: {draft.id}",
        f"Resume source id: {draft.resume_id}",
        f"Target id: {draft.target_id}",
        f"Resume source SHA-256: {draft.source_sha256}",
        f"Mode: {draft.mode}",
        "Status: approved exact version. Human approval is not a fact check, so review before use.",
        "",
        "SKILL PROVENANCE (where each skill came from, not independent verification)",
        *(f"{e.skill}: {e.source} ({e.review_status})" for e in resume.parsed.skills),
        "",
        "RESUME DRAFT",
        draft.tailored_resume,
        "",
        "COVER NOTE",
        draft.cover_note,
        "",
        _CONTEXT_HEADINGS[target.kind],
        f"Title: {target.title}",
        f"Organization: {target.organization}",
        f"Target SHA-256: {target.raw_sha256}",
        "Raw pasted text:" if target.kind == "pasted_target" else "Listing text:",
        target.raw_text,
    ]
    return "\n".join(lines) + "\n"
