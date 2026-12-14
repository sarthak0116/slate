import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import Engine

from slate.api.auth import Principal, current_user, get_engine
from slate.api.errors import ApiError
from slate.api.schemas import ApiModel
from slate.db import drafts, resumes, targets
from slate.db.engine import session_scope
from slate.domain import jobs
from slate.domain import targets as domain

router = APIRouter(tags=["targets"])


class TargetListItem(ApiModel):
    id: uuid.UUID
    parent_id: uuid.UUID | None
    root_id: uuid.UUID
    version: int
    title: str
    organization: str
    raw_sha256: str
    # Display only: Slate never fetches it.
    source_url: str | None
    label: Literal["user_pasted_not_verified"]
    created_at: datetime


class TargetListEntry(TargetListItem):
    # Fit against the given resume, for the newest version of each lineage only; null otherwise.
    match_score: float | None = None
    matched_skills: list[str] | None = None
    missing_skills: list[str] | None = None
    reason: str | None = None


class Target(TargetListItem):
    # Context for drafts, never applicant evidence.
    raw_text: str


class TargetBody(ApiModel):
    title: str
    organization: str
    raw_text: str
    source_url: str | None = None


def _not_found() -> ApiError:
    return ApiError(404, "not_found", "Target not found.")


@router.post("/targets", response_model=Target, status_code=201)
def create_target(
    body: TargetBody, principal: Principal = Depends(current_user), engine: Engine = Depends(get_engine)
) -> Target:
    target = domain.create_target(body.title, body.organization, body.raw_text, body.source_url)
    with session_scope(engine) as session:
        stored = targets.create(session, principal.id, target)
    return _target_out(stored)


@router.get("/targets", response_model=list[TargetListEntry])
def list_targets(
    resume_id: Annotated[uuid.UUID | None, Query(alias="resumeId")] = None,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
) -> list[TargetListEntry]:
    with session_scope(engine) as session:
        items = targets.list_for_user(session, principal.id)
        out = [TargetListEntry.model_validate(item, from_attributes=True) for item in items]
        if resume_id is None:
            return out
        resume = resumes.get(session, principal.id, resume_id)
        if resume is None:
            raise ApiError(404, "not_found", "Resume not found.")
        skills = [e.skill for e in resume.parsed.skills]
        newest: set[uuid.UUID] = set()
        for entry in out:  # newest first, so the first of each lineage is its latest version
            if entry.root_id in newest:
                continue
            newest.add(entry.root_id)
            stored = targets.get(session, principal.id, entry.id)
            if stored is None:
                continue
            m = jobs.match(skills, domain.as_listing(stored.target))
            entry.match_score = m.match_score
            entry.matched_skills = list(m.matched_skills)
            entry.missing_skills = list(m.missing_skills)
            entry.reason = m.reason
    return out


@router.get("/targets/{target_id}", response_model=Target)
def get_target(
    target_id: uuid.UUID, principal: Principal = Depends(current_user), engine: Engine = Depends(get_engine)
) -> Target:
    with session_scope(engine) as session:
        stored = targets.get(session, principal.id, target_id)
    if stored is None:
        raise _not_found()
    return _target_out(stored)


@router.post("/targets/{target_id}/revise", response_model=Target, status_code=201)
def revise_target(
    target_id: uuid.UUID,
    body: TargetBody,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
) -> Target:
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        parent = targets.get(session, principal.id, target_id)
        if parent is None:
            raise _not_found()
        revised = domain.revise_target(
            parent.target, body.title, body.organization, body.raw_text, body.source_url
        )
        stored = targets.create(session, principal.id, revised)
        lineage = targets.lineage_ids(session, principal.id, revised.root_id)
        drafts.reset_for_target(session, principal.id, lineage, revised.id, drafts.now(session))
    return _target_out(stored)


def _target_out(stored: targets.StoredTarget) -> Target:
    t = stored.target
    return Target(
        id=t.id,
        parent_id=t.parent_id,
        root_id=t.root_id,
        version=stored.version,
        title=t.title,
        organization=t.organization,
        raw_sha256=t.raw_sha256,
        source_url=t.source_url,
        label=t.label,
        created_at=stored.created_at,
        raw_text=t.raw_text,
    )
