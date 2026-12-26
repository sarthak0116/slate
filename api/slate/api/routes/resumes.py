import uuid
from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, UploadFile
from pydantic import StrictBool
from sqlalchemy import Engine
from starlette.concurrency import run_in_threadpool

from slate.api.auth import Principal, current_user, get_engine, get_resume_llm
from slate.api.errors import ApiError
from slate.api.schemas import ApiModel
from slate.db import drafts, llm_calls, resumes
from slate.db.engine import read_scope, session_scope
from slate.domain import resume as domain
from slate.domain.review import apply_skill_review
from slate.domain.score import score_resume
from slate.domain.skills import ReviewStatus, SkillSource, evidence_lines
from slate.llm.client import LLMClient, LLMUnavailable
from slate.llm.resume_extract import extract_with_model, merge

router = APIRouter(tags=["resumes"])

GUEST_MAX_LINEAGES = 1


class ResumeSkill(ApiModel):
    skill: str
    source: SkillSource
    review_status: ReviewStatus
    evidence: str
    # 0-based index into sourceText.split("\n"); null for self-reported skills or when not found.
    line: int | None


class UncertainResumeSkill(ApiModel):
    skill: str
    source: SkillSource
    evidence: str
    reason: str
    line: int | None


class EducationEntry(ApiModel):
    degree: str
    institute: str
    year: int | None


class ExperienceEntry(ApiModel):
    title: str
    org: str
    months: int | None


class SectionPreview(ApiModel):
    status: Literal["source_section_needs_review", "not_recognized"]
    source_lines: list[str]


class Insight(ApiModel):
    summary: str | None
    tips: list[str]


class ScoreCheck(ApiModel):
    id: str
    label: str
    points: int
    max: int
    detail: str


class ResumeScore(ApiModel):
    total: int
    checks: list[ScoreCheck]


class Resume(ApiModel):
    id: uuid.UUID
    parent_id: uuid.UUID | None
    root_id: uuid.UUID
    version: int
    created_at: datetime
    source_sha256: str
    source_text: str
    name: str | None
    skills: list[ResumeSkill]
    uncertain_skills: list[UncertainResumeSkill]
    education: list[EducationEntry]
    experience: list[ExperienceEntry]
    education_preview: SectionPreview
    experience_preview: SectionPreview
    score: ResumeScore
    insight: Insight | None


class ResumeListItem(ApiModel):
    id: uuid.UUID
    parent_id: uuid.UUID | None
    root_id: uuid.UUID
    version: int
    created_at: datetime
    name: str | None
    skill_count: int


class CreateResume(ApiModel):
    text: str


class ReviewResume(ApiModel):
    confirm: list[str] = []
    remove: list[str] = []
    add: list[str] = []
    confirmed: StrictBool = False


def _not_found() -> ApiError:
    return ApiError(404, "not_found", "Resume not found.")


@router.post("/resumes", response_model=Resume, status_code=201)
def create_resume(
    body: CreateResume,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
    llm: LLMClient | None = Depends(get_resume_llm),
) -> Resume:
    return _create(engine, principal, body.text, llm)


@router.post("/resumes/pdf", response_model=Resume, status_code=201)
async def create_resume_from_pdf(
    file: UploadFile,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
    llm: LLMClient | None = Depends(get_resume_llm),
) -> Resume:
    data = await file.read()
    text = await run_in_threadpool(domain.extract_pdf_text, data)
    return await run_in_threadpool(_create, engine, principal, text, llm)


class PdfText(ApiModel):
    text: str


@router.post("/resumes/pdf/text", response_model=PdfText)
async def pdf_text(file: UploadFile, principal: Principal = Depends(current_user)) -> PdfText:
    """The selectable text of the signer's own PDF, stored nowhere. The web app shows it on the paper while
    the resume is read, then creates the resume from the text."""
    data = await file.read()
    return PdfText(text=await run_in_threadpool(domain.extract_pdf_text, data))


@router.get("/resumes", response_model=list[ResumeListItem])
def list_resumes(
    principal: Principal = Depends(current_user), engine: Engine = Depends(get_engine)
) -> list[ResumeListItem]:
    with read_scope(engine) as session:
        items = resumes.list_for_user(session, principal.id)
    return [ResumeListItem.model_validate(item, from_attributes=True) for item in items]


@router.get("/resumes/{resume_id}", response_model=Resume)
def get_resume(
    resume_id: uuid.UUID, principal: Principal = Depends(current_user), engine: Engine = Depends(get_engine)
) -> Resume:
    with read_scope(engine) as session:
        stored = resumes.get(session, principal.id, resume_id)
    if stored is None:
        raise _not_found()
    return _resume_out(stored)


@router.post("/resumes/{resume_id}/review", response_model=Resume, status_code=201)
def review_resume(
    resume_id: uuid.UUID,
    body: ReviewResume,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
) -> Resume:
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        parent = resumes.get(session, principal.id, resume_id)
        if parent is None:
            raise _not_found()
        reviewed = apply_skill_review(parent.parsed, body.confirm, body.remove, body.add, body.confirmed)
        stored = resumes.create_reviewed(session, principal.id, parent, reviewed)
        # Approved drafts built on earlier versions of this lineage drop back to draft (SPEC 4.1).
        lineage = resumes.lineage_ids(session, principal.id, stored.root_id)
        drafts.reset_for_resume(session, principal.id, lineage, stored.id, drafts.now(session))
    return _resume_out(stored)


def _create(engine: Engine, principal: Principal, text: str, llm: LLMClient | None) -> Resume:
    parsed = domain.parse_text(text)
    insight: dict[str, Any] | None = None
    if llm is not None and _may_call_model(engine, principal):
        try:
            found = extract_with_model(text, llm)
        except LLMUnavailable:
            pass  # the rule parser's result stands on its own
        else:
            parsed = merge(parsed, found)
            if found.summary or found.tips:
                insight = {"summary": found.summary, "tips": list(found.tips)}
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        if principal.is_anonymous and resumes.count_roots(session, principal.id) >= GUEST_MAX_LINEAGES:
            raise ApiError(403, "guest_limit", "Create an account to keep more than one resume.")
        stored = resumes.create_root(session, principal.id, text, parsed, insight)
    return _resume_out(stored)


def _may_call_model(engine: Engine, principal: Principal) -> bool:
    """Reserves one model call within the usage limits, in its own short transaction, so the call
    itself holds no lock. A guest who could not keep the resume anyway spends nothing."""
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        if principal.is_anonymous and resumes.count_roots(session, principal.id) >= GUEST_MAX_LINEAGES:
            raise ApiError(403, "guest_limit", "Create an account to keep more than one resume.")
        return llm_calls.reserve(session, principal.id, anonymous=principal.is_anonymous)


def _resume_out(stored: resumes.StoredResume) -> Resume:
    parsed = stored.parsed
    # Both lists in one call, so the text is split into lines and normalized once.
    evidence = [e.evidence for e in parsed.skills] + [u.evidence for u in parsed.uncertain_skills]
    lines = evidence_lines(stored.source_text, evidence)
    skill_lines, uncertain_lines = lines[: len(parsed.skills)], lines[len(parsed.skills) :]

    def preview(p: domain.SectionPreview) -> SectionPreview:
        return SectionPreview(status=p.status, source_lines=list(p.source_lines))

    return Resume(
        id=stored.id,
        parent_id=stored.parent_id,
        root_id=stored.root_id,
        version=stored.version,
        created_at=stored.created_at,
        source_sha256=parsed.source_sha256,
        source_text=stored.source_text,
        name=parsed.name,
        skills=[
            ResumeSkill(
                skill=e.skill,
                source=e.source,
                review_status=e.review_status,
                evidence=e.evidence,
                line=None if e.source == "user_statement" else line,
            )
            for e, line in zip(parsed.skills, skill_lines, strict=True)
        ],
        uncertain_skills=[
            UncertainResumeSkill(
                skill=u.skill, source=u.source, evidence=u.evidence, reason=u.reason, line=line
            )
            for u, line in zip(parsed.uncertain_skills, uncertain_lines, strict=True)
        ],
        education=[
            EducationEntry(degree=e.degree, institute=e.institute, year=e.year) for e in parsed.education
        ],
        experience=[ExperienceEntry(title=e.title, org=e.org, months=e.months) for e in parsed.experience],
        education_preview=preview(parsed.education_preview),
        experience_preview=preview(parsed.experience_preview),
        score=_score_out(stored),
        insight=Insight.model_validate(stored.insight) if stored.insight else None,
    )


def _score_out(stored: resumes.StoredResume) -> ResumeScore:
    score = score_resume(stored.source_text, stored.parsed)
    checks = [
        ScoreCheck(id=c.id, label=c.label, points=c.points, max=c.max, detail=c.detail) for c in score.checks
    ]
    return ResumeScore(total=score.total, checks=checks)
