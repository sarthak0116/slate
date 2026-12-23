"""Drafts, approvals and export: the approval gate.

Every draft starts unapproved. Status is computed from stored approval events by the domain,
never trusted from a stored field. Approve, edit and export check the exact stored draft
against the newest version of its resume lineage and target lineage (or the current job
listing), so a draft built on a superseded source version can no longer be approved or exported.
"""

import hashlib
import uuid
from dataclasses import replace
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from slate.api.auth import Principal, current_user, get_engine, get_llm, require_account
from slate.api.errors import ApiError
from slate.api.schemas import ApiModel
from slate.db import drafts, jobs, llm_calls, resumes, targets
from slate.db.engine import session_scope
from slate.domain.approvals import Status, decide, edit_draft, export_text
from slate.domain.claims import HONEST_LIMITS
from slate.domain.drafts import (
    Draft as DomainDraft,
)
from slate.domain.drafts import (
    DraftError,
    Mode,
    ResumeVersion,
    TargetContext,
    ai_draft,
    job_focus,
    rearranged_draft,
    source_preserving_draft,
    template_draft,
)
from slate.domain.reword import require_line, suggest_rewording
from slate.llm.client import LLMClient

router = APIRouter(tags=["drafts"])

GUEST_MAX_DRAFTS = 1


class DraftViolation(ApiModel):
    code: str
    line: str
    detail: str


class Draft(ApiModel):
    id: uuid.UUID
    parent_id: uuid.UUID | None
    resume_id: uuid.UUID
    # Exactly one of targetId and jobId is set.
    target_id: uuid.UUID | None
    job_id: uuid.UUID | None
    mode: Mode
    tailored_resume: str
    cover_note: str
    content_sha256: str
    ai_generated: bool
    # Computed from approval events on every read.
    status: Status
    claims_checked: list[str]
    skill_gaps: list[str]
    # The resume's skills that the job names, in the job's order: what the draft puts first.
    focus_skills: list[str]
    # The role the draft is for, as its job listing or newest target version names it.
    for_title: str
    for_organization: str
    violations: list[DraftViolation]
    requires_approval: bool
    honest_limits: str
    created_at: datetime


class CreateDraft(ApiModel):
    resume_id: uuid.UUID
    target_id: uuid.UUID | None = None
    job_id: uuid.UUID | None = None
    mode: Mode


class EditDraft(ApiModel):
    tailored_resume: str
    cover_note: str


class RewordRequest(ApiModel):
    line: str


class Rewording(ApiModel):
    line: str
    suggestion: str
    # Words the suggestion adds that the line does not have. The checks cannot tell if they are true.
    new_words: list[str]


class ApprovalRequest(ApiModel):
    draft_id: uuid.UUID
    decision: Literal["approve", "reject"]


def _not_found(what: str) -> ApiError:
    return ApiError(404, "not_found", f"{what} not found.")


@router.post("/drafts", response_model=Draft, status_code=201)
def create_draft(
    body: CreateDraft,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
    llm: LLMClient | None = Depends(get_llm),
) -> Draft:
    if (body.target_id is None) == (body.job_id is None):
        raise ApiError(422, "invalid_request", "Give exactly one of targetId or jobId.")
    with session_scope(engine) as session:
        # Checked early too, so a guest over the limit costs no model call.
        _check_guest_limit(session, principal)
        resume = resumes.get(session, principal.id, body.resume_id)
        if resume is None:
            raise _not_found("Resume")
        target = _requested_context(session, principal.id, body)
        _require_newest(session, principal.id, body)
    # Generated outside the transaction: AI mode waits on the model.
    version = ResumeVersion(resume.id, resume.source_text, resume.parsed)
    draft = _generate(body.mode, version, target, llm)
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        _check_guest_limit(session, principal)
        # Again under the lock: a review or revision may have landed while the draft was generated.
        _require_newest(session, principal.id, body)
        stored = drafts.create(session, principal.id, draft, target_id=body.target_id, job_id=body.job_id)
    return _draft_out(stored, version, target)


@router.get("/drafts", response_model=list[Draft])
def list_drafts(
    principal: Principal = Depends(current_user), engine: Engine = Depends(get_engine)
) -> list[Draft]:
    with session_scope(engine) as session:
        stored = drafts.list_for_user(session, principal.id)
        contexts = _current_contexts(session, principal.id, stored)
        return [_draft_out(s, *context) for s, context in zip(stored, contexts, strict=True)]


@router.get("/drafts/{draft_id}", response_model=Draft)
def get_draft(
    draft_id: uuid.UUID, principal: Principal = Depends(current_user), engine: Engine = Depends(get_engine)
) -> Draft:
    with session_scope(engine) as session:
        stored = drafts.get(session, principal.id, draft_id)
        if stored is None:
            raise _not_found("Draft")
        return _draft_out(stored, *_current_context(session, principal.id, stored))


@router.post("/drafts/{draft_id}/edit", response_model=Draft, status_code=201)
def edit(
    draft_id: uuid.UUID,
    body: EditDraft,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
) -> Draft:
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        parent = drafts.get(session, principal.id, draft_id)
        if parent is None:
            raise _not_found("Draft")
        resume, target = _current_context(session, principal.id, parent)
        child, cleared = edit_draft(
            parent.draft,
            parent.events,
            tailored_resume=body.tailored_resume,
            cover_note=body.cover_note,
            resume=resume,
            target=target,
            user_id=principal.id,
            now=drafts.now(session),
        )
        stored = drafts.create(session, principal.id, child, target_id=parent.target_id, job_id=parent.job_id)
        if cleared is not None:
            drafts.append_event(session, principal.id, cleared)
    return _draft_out(stored, resume, target)


@router.post("/approvals", response_model=Draft, tags=["approvals"])
def approve_or_reject(
    body: ApprovalRequest,
    principal: Principal = Depends(require_account),
    engine: Engine = Depends(get_engine),
) -> Draft:
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        stored = drafts.get(session, principal.id, body.draft_id)
        if stored is None:
            raise _not_found("Draft")
        resume, target = _current_context(session, principal.id, stored)
        event = decide(
            stored.draft,
            stored.events,
            body.decision,
            principal.id,
            drafts.now(session),
            resume=resume,
            target=target,
        )
        drafts.append_event(session, principal.id, event)
    return _draft_out(replace(stored, events=(*stored.events, event)), resume, target)


@router.post("/drafts/{draft_id}/reword", response_model=Rewording)
def reword(
    draft_id: uuid.UUID,
    body: RewordRequest,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
    llm: LLMClient | None = Depends(get_llm),
) -> Rewording:
    """New wording for one line of the draft. Suggests only: accepting it is an edit."""
    with session_scope(engine) as session:
        stored = drafts.get(session, principal.id, draft_id)
        if stored is None:
            raise _not_found("Draft")
        resume, target = _current_context(session, principal.id, stored)
    require_line(body.line, stored.draft.tailored_resume)
    if llm is None:
        raise DraftError("ai_unavailable", "Rewording is unavailable right now. Try again later.")
    with session_scope(engine) as session:
        allowed = llm_calls.reserve(
            session, principal.id, anonymous=principal.is_anonymous, purpose="draft_reword"
        )
    if not allowed:
        raise ApiError(429, "rewording_limit", "You have used today's rewordings. Try again tomorrow.")
    # The model call runs outside any transaction.
    found = suggest_rewording(body.line, stored.draft.tailored_resume, resume, job_focus(resume, target), llm)
    return Rewording(line=found.line, suggestion=found.suggestion, new_words=list(found.new_words))


@router.get(
    "/drafts/{draft_id}/export",
    response_class=PlainTextResponse,
    responses={200: {"content": {"text/plain": {}}, "description": "The approved draft as plain text."}},
)
def export(
    draft_id: uuid.UUID, principal: Principal = Depends(require_account), engine: Engine = Depends(get_engine)
) -> PlainTextResponse:
    with session_scope(engine) as session:
        stored = drafts.get(session, principal.id, draft_id)
        if stored is None:
            raise _not_found("Draft")
        resume, target = _current_context(session, principal.id, stored)
    # Raises not_approved (422) unless the events approve this exact content, then re-runs every check.
    body = export_text(stored.draft, stored.events, resume, target)
    disposition = f'attachment; filename="slate-draft-{stored.id}.txt"'
    return PlainTextResponse(body, headers={"Content-Disposition": disposition})


def _check_guest_limit(session: Session, principal: Principal) -> None:
    if principal.is_anonymous and drafts.count_roots(session, principal.id) >= GUEST_MAX_DRAFTS:
        raise ApiError(403, "guest_limit", "Create an account to keep more than one draft.")


def _require_newest(session: Session, user_id: uuid.UUID, body: CreateDraft) -> None:
    """Refuse an older resume or target version: approval checks the newest one, so a draft built
    on an older version could never be approved."""
    resume = resumes.get(session, user_id, body.resume_id)
    assert resume is not None  # checked by the caller
    newest_resume = resumes.latest(session, user_id, resume.root_id)
    stale = newest_resume is None or newest_resume.id != resume.id
    if body.target_id is not None:
        target = targets.get(session, user_id, body.target_id)
        assert target is not None  # checked by the caller
        newest_target = targets.latest(session, user_id, target.target.root_id)
        stale = stale or newest_target is None or newest_target.target.id != body.target_id
    if stale:
        raise ApiError(422, "stale_source", "Use the latest version of this resume or job description.")


def _generate(mode: Mode, resume: ResumeVersion, target: TargetContext, llm: LLMClient | None) -> DomainDraft:
    if mode == "rearranged":
        return rearranged_draft(resume, target)
    if mode == "template":
        return template_draft(resume, target)
    if mode == "source_preserving":
        return source_preserving_draft(resume, target)
    if llm is None:
        raise DraftError("ai_unavailable", "AI drafting is unavailable, so use a template draft.")
    return ai_draft(resume, target, llm)


def _requested_context(session: Session, user_id: uuid.UUID, body: CreateDraft) -> TargetContext:
    if body.target_id is not None:
        stored = targets.get(session, user_id, body.target_id)
        if stored is None:
            raise _not_found("Target")
        return _target_context(stored)
    assert body.job_id is not None
    listing = jobs.get(session, body.job_id)
    if listing is None:
        raise _not_found("Job")
    return _job_context(listing)


def _current_context(
    session: Session, user_id: uuid.UUID, stored: drafts.StoredDraft
) -> tuple[ResumeVersion, TargetContext]:
    return _current_contexts(session, user_id, [stored])[0]


def _current_contexts(
    session: Session, user_id: uuid.UUID, stored: list[drafts.StoredDraft]
) -> list[tuple[ResumeVersion, TargetContext]]:
    """For each draft, the newest resume version of its lineage and its current target or job. A draft
    built on an older version fails check_draft with source_changed or target_changed."""
    # Foreign keys with the same owner, so each of these is found.
    newest_resumes = resumes.newest_of(session, user_id, {s.draft.resume_id for s in stored})
    newest_targets = targets.newest_of(session, user_id, {s.target_id for s in stored if s.target_id})
    listings = jobs.get_many(session, {s.job_id for s in stored if s.job_id})
    contexts = []
    for s in stored:
        resume = newest_resumes[s.draft.resume_id]
        if s.target_id is not None:
            context = _target_context(newest_targets[s.target_id])
        else:
            assert s.job_id is not None
            context = _job_context(listings[s.job_id])
        contexts.append((ResumeVersion(resume.id, resume.source_text, resume.parsed), context))
    return contexts


def _target_context(stored: targets.StoredTarget) -> TargetContext:
    t = stored.target
    return TargetContext(t.id, t.title, t.organization, t.raw_text, t.raw_sha256)


def _job_context(stored: jobs.StoredListing) -> TargetContext:
    # A JOB IS NOT A TARGET. The domain drafts against a TargetContext, so a shared job listing is
    # wrapped as one here: its id is the job id and its text is generated from the stored listing,
    # not pasted by the user. It is context only, never applicant evidence. The hash binds the draft
    # to the listing as it was, so a refreshed listing fails approve and export with target_changed.
    listing = stored.listing
    raw = f"Location: {listing.location}\nSkills: {', '.join(listing.skills)}"
    return TargetContext(
        stored.id,
        listing.title,
        listing.company,
        raw,
        hashlib.sha256(raw.encode("utf-8")).hexdigest(),
        kind="job_listing",
    )


def _draft_out(stored: drafts.StoredDraft, resume: ResumeVersion, target: TargetContext) -> Draft:
    d = stored.draft
    return Draft(
        id=d.id,
        parent_id=d.parent_id,
        resume_id=d.resume_id,
        target_id=stored.target_id,
        job_id=stored.job_id,
        mode=d.mode,
        tailored_resume=d.tailored_resume,
        cover_note=d.cover_note,
        content_sha256=d.content_sha256,
        ai_generated=d.ai_generated,
        status=stored.status,
        claims_checked=list(d.claims_checked),
        skill_gaps=list(d.skill_gaps),
        focus_skills=job_focus(resume, target),
        for_title=target.title,
        for_organization=target.organization,
        violations=[DraftViolation(code=v.code, line=v.line, detail=v.detail) for v in d.violations],
        requires_approval=d.requires_approval,
        honest_limits=HONEST_LIMITS,
        created_at=stored.created_at,
    )
