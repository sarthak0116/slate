import uuid
from collections.abc import Callable
from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import Engine

from slate.api.auth import Principal, current_user, get_engine, get_resume_llm
from slate.api.errors import ApiError
from slate.api.schemas import ApiModel
from slate.db import drafts, link_checks, llm_calls, resumes, targets
from slate.db import jobs as job_repo
from slate.db.engine import read_scope, session_scope
from slate.domain import jobs
from slate.domain import targets as domain
from slate.domain.fit_check import NOTE, check_fit
from slate.domain.requirements import from_json, requirements_by_rules, to_json
from slate.domain.roadmap import load_learning
from slate.links.readers import read_link
from slate.links.types import LinkError, ReadPosting
from slate.llm.client import LLMClient
from slate.llm.requirements_extract import extract_requirements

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
    label: Literal["user_pasted_not_verified", "fetched_from_link"]
    created_at: datetime


class TargetListEntry(TargetListItem):
    # Fit against the given resume, for the newest version of each lineage only; null otherwise.
    match_score: float | None = None
    fit_rank: float | None = None
    matched_skills: list[str] | None = None
    missing_skills: list[str] | None = None
    reason: str | None = None


class RequirementOut(ApiModel):
    kind: Literal["minimum", "preferred"]
    text: str
    quote: str
    skills: list[str]


class RequirementsOut(ApiModel):
    items: list[RequirementOut]
    years_min: int | None
    degree: Literal["bachelor", "master", "phd"] | None
    by: Literal["model", "rules"]


class Target(TargetListItem):
    # Context for drafts, never applicant evidence.
    raw_text: str
    # The posting's requirements, read when this version was made. Null for versions made before.
    requirements: RequirementsOut | None


class LinkBody(ApiModel):
    url: Annotated[str, Field(min_length=1, max_length=2048)]


async def get_link_reader() -> Callable[[str], ReadPosting]:
    return read_link


def _requirements(engine: Engine, principal: Principal, text: str, llm: LLMClient | None) -> dict[str, Any]:
    """The model's reading when a call fits the usage limits, otherwise (or when it fails) the rules'."""
    if llm is not None:
        with session_scope(engine) as session:
            allowed = llm_calls.reserve(
                session, principal.id, anonymous=principal.is_anonymous, purpose="requirements_extract"
            )
        if allowed:
            found = extract_requirements(text, llm)
            if found is not None:
                return to_json(found)
    return to_json(requirements_by_rules(text))


class TargetBody(ApiModel):
    title: str
    organization: str
    raw_text: str
    source_url: str | None = None


def _not_found() -> ApiError:
    return ApiError(404, "not_found", "Target not found.")


@router.post("/targets", response_model=Target, status_code=201)
def create_target(
    body: TargetBody,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
    llm: LLMClient | None = Depends(get_resume_llm),
) -> Target:
    target = domain.create_target(body.title, body.organization, body.raw_text, body.source_url)
    requirements = _requirements(engine, principal, target.raw_text, llm)
    with session_scope(engine) as session:
        stored = targets.create(session, principal.id, target, requirements)
    return _target_out(stored)


@router.post("/targets/from-link", response_model=Target, status_code=201)
def create_target_from_link(
    body: LinkBody,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
    llm: LLMClient | None = Depends(get_resume_llm),
    reader: Callable[[str], ReadPosting] = Depends(get_link_reader),
) -> Target:
    """Read a job link (see slate.links for which sites and the fetch-safety rules), split its
    requirements and keep it as a target labelled fetched_from_link."""
    with session_scope(engine) as session:
        if not link_checks.reserve(session, principal.id):
            raise ApiError(429, "link_rate_limited", "You've checked 10 links this hour. Try again later.")
    try:
        posting = reader(body.url.strip())
    except LinkError as exc:
        raise ApiError(400 if exc.code == "link_not_allowed" else 422, exc.code, exc.message) from None
    target = domain.create_target(
        _one_line(posting.title, domain.TITLE_MAX) or "Job posting",
        _one_line(posting.company, domain.ORGANIZATION_MAX) or posting.site or "Unknown",
        posting.text[: domain.RAW_TEXT_MAX],
        posting.url,
        label=domain.LINK_LABEL,
    )
    requirements = _requirements(engine, principal, target.raw_text, llm)
    with session_scope(engine) as session:
        stored = targets.create(session, principal.id, target, requirements)
    return _target_out(stored)


def _one_line(value: str, limit: int) -> str:
    """Display text from another site: printable characters only, one line, within the field limit."""
    clean = "".join(c for c in value if c.isprintable())
    return " ".join(clean.split())[:limit]


@router.get("/targets", response_model=list[TargetListEntry])
def list_targets(
    resume_id: Annotated[uuid.UUID | None, Query(alias="resumeId")] = None,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
) -> list[TargetListEntry]:
    with read_scope(engine) as session:
        items = targets.list_for_user(session, principal.id)
        out = [TargetListEntry.model_validate(item, from_attributes=True) for item in items]
        if resume_id is None:
            return out
        resume = resumes.get(session, principal.id, resume_id)
        if resume is None:
            raise ApiError(404, "not_found", "Resume not found.")
        skills = [e.skill for e in resume.parsed.skills]
        newest: dict[uuid.UUID, TargetListEntry] = {}
        for entry in out:  # newest first, so the first of each lineage is its latest version
            newest.setdefault(entry.root_id, entry)
        found = targets.get_many(session, principal.id, [entry.id for entry in newest.values()])
        for entry in newest.values():
            stored = found.get(entry.id)
            if stored is None:
                continue
            m = jobs.match(skills, domain.as_listing(stored.target))
            entry.match_score = m.match_score
            entry.fit_rank = m.fit_rank
            entry.matched_skills = list(m.matched_skills)
            entry.missing_skills = list(m.missing_skills)
            entry.reason = m.reason
    return out


@router.get("/targets/{target_id}", response_model=Target)
def get_target(
    target_id: uuid.UUID, principal: Principal = Depends(current_user), engine: Engine = Depends(get_engine)
) -> Target:
    with read_scope(engine) as session:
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
    llm: LLMClient | None = Depends(get_resume_llm),
) -> Target:
    with session_scope(engine) as session:
        if targets.get(session, principal.id, target_id) is None:
            raise _not_found()
    requirements = _requirements(engine, principal, body.raw_text, llm)
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        parent = targets.get(session, principal.id, target_id)
        if parent is None:
            raise _not_found()
        revised = domain.revise_target(
            parent.target, body.title, body.organization, body.raw_text, body.source_url
        )
        stored = targets.create(session, principal.id, revised, requirements)
        lineage = targets.lineage_ids(session, principal.id, revised.root_id)
        drafts.reset_for_target(session, principal.id, lineage, revised.id, drafts.now(session))
    return _target_out(stored)


class CheckedOut(ApiModel):
    kind: Literal["minimum", "preferred"]
    text: str
    quote: str
    mark: Literal["met", "unproven", "missing", "unknown"]
    # The resume line that shows a met requirement in use.
    resume_evidence: str | None


class FixOut(ApiModel):
    kind: Literal["resume_fix", "learn", "apply"]
    title: str
    detail: str
    eta_weeks: int | None
    job_id: uuid.UUID | None


class FitCheckOut(ApiModel):
    verdict: Literal["not_yet", "stretch", "worth_applying", "strong_fit", "unclear"]
    minimum_met: int
    minimum_total: int
    preferred_met: int
    preferred_total: int
    holding_back: str | None
    requirements: list[CheckedOut]
    fixes: list[FixOut]
    note: str


@router.get("/targets/{target_id}/check", response_model=FitCheckOut)
def check_target(
    target_id: uuid.UUID,
    resume_id: Annotated[uuid.UUID, Query(alias="resumeId")],
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
) -> FitCheckOut:
    """How the resume version fits this posting's own requirements. Not a hiring prediction."""
    with read_scope(engine) as session:
        stored = targets.get(session, principal.id, target_id)
        if stored is None:
            raise _not_found()
        resume = resumes.get(session, principal.id, resume_id)
        if resume is None:
            raise ApiError(404, "not_found", "Resume not found.")
        listings = [(s.id, s.listing) for s in job_repo.list_listings(session)]
    req = (
        from_json(stored.requirements)
        if stored.requirements
        else requirements_by_rules(stored.target.raw_text)
    )
    fit = check_fit(resume.parsed, resume.source_text, req, listings, load_learning())
    return FitCheckOut(
        verdict=fit.verdict,
        minimum_met=fit.minimum_met,
        minimum_total=fit.minimum_total,
        preferred_met=fit.preferred_met,
        preferred_total=fit.preferred_total,
        holding_back=fit.holding_back,
        requirements=[
            CheckedOut(
                kind=c.requirement.kind,
                text=c.requirement.text,
                quote=c.requirement.quote,
                mark=c.mark,
                resume_evidence=c.resume_evidence,
            )
            for c in fit.checked
        ],
        fixes=[
            FixOut(kind=f.kind, title=f.title, detail=f.detail, eta_weeks=f.eta_weeks, job_id=f.job_id)
            for f in fit.fixes
        ],
        note=NOTE,
    )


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
        requirements=RequirementsOut.model_validate(stored.requirements) if stored.requirements else None,
    )
