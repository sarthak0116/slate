import uuid

from fastapi import APIRouter, Depends
from sqlalchemy import Engine

from slate.api.auth import Principal, get_engine, require_account
from slate.api.errors import ApiError
from slate.api.schemas import ApiModel
from slate.db import jobs, resumes
from slate.db.engine import session_scope
from slate.domain.roadmap import build_roadmap, load_sample_learning

router = APIRouter(tags=["roadmap"])


class RoadmapRequest(ApiModel):
    resume_id: uuid.UUID
    target_role: str


class LearningResource(ApiModel):
    label: str
    url: str | None


class Milestone(ApiModel):
    title: str
    why: str
    resources: list[LearningResource]
    eta_weeks: int
    skill: str


class Roadmap(ApiModel):
    target_role: str
    milestones: list[Milestone]


@router.post("/roadmap", response_model=Roadmap)
def create_roadmap(
    body: RoadmapRequest,
    principal: Principal = Depends(require_account),
    engine: Engine = Depends(get_engine),
) -> Roadmap:
    with session_scope(engine) as session:
        resume = resumes.get(session, principal.id, body.resume_id)
        if resume is None:
            raise ApiError(404, "not_found", "Resume not found.")
        stored = jobs.list_listings(session)
    skills = [e.skill for e in resume.parsed.skills]
    milestones = build_roadmap(skills, body.target_role, [s.listing for s in stored], load_sample_learning())
    return Roadmap(
        target_role=body.target_role,
        milestones=[
            Milestone(
                title=m.title,
                why=m.why,
                resources=[LearningResource(label=r.label, url=r.url) for r in m.resources],
                eta_weeks=m.eta_weeks,
                skill=m.skill,
            )
            for m in milestones
        ],
    )
