import uuid
from typing import Annotated, Self

from fastapi import APIRouter, Depends
from pydantic import Field, model_validator
from sqlalchemy import Engine

from slate.api.auth import Principal, current_user, get_engine
from slate.api.errors import ApiError
from slate.api.schemas import ApiModel
from slate.db import jobs, resumes, targets
from slate.db.engine import session_scope
from slate.domain.jobs import Listing
from slate.domain.roadmap import build_roadmap, load_learning
from slate.domain.targets import as_listing

router = APIRouter(tags=["roadmap"])

MAX_JOB_IDS = 500
MAX_TARGET_IDS = 50


class RoadmapRequest(ApiModel):
    """The roles in view: listing ids and pasted-job (target) ids. `focusJobId` or `focusTargetId`
    narrows the milestones to that one role's gaps, still counted across every role given."""

    resume_id: uuid.UUID
    job_ids: Annotated[list[uuid.UUID], Field(max_length=MAX_JOB_IDS)] = []
    target_ids: Annotated[list[uuid.UUID], Field(max_length=MAX_TARGET_IDS)] = []
    focus_job_id: uuid.UUID | None = None
    focus_target_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _check_ids(self) -> Self:
        if not self.job_ids and not self.target_ids:
            raise ValueError("Give at least one job or target id.")
        if self.focus_job_id is not None and self.focus_target_id is not None:
            raise ValueError("Focus on one role at most.")
        if self.focus_job_id is not None and self.focus_job_id not in self.job_ids:
            raise ValueError("focusJobId must be one of jobIds.")
        if self.focus_target_id is not None and self.focus_target_id not in self.target_ids:
            raise ValueError("focusTargetId must be one of targetIds.")
        return self


class LearningResource(ApiModel):
    label: str
    url: str | None


class Milestone(ApiModel):
    title: str
    why: str
    resources: list[LearningResource]
    eta_weeks: int
    skill: str
    # "21 of 143": how many of the roles in view ask for the skill.
    demand: str


class Roadmap(ApiModel):
    milestones: list[Milestone]


@router.post("/roadmap", response_model=Roadmap)
def create_roadmap(
    body: RoadmapRequest,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
) -> Roadmap:
    listings: list[Listing] = []
    focus: Listing | None = None
    with session_scope(engine) as session:
        resume = resumes.get(session, principal.id, body.resume_id)
        if resume is None:
            raise ApiError(404, "not_found", "Resume not found.")
        found_jobs = jobs.get_many(session, body.job_ids)
        found_targets = targets.get_many(session, principal.id, body.target_ids)
        for job_id in dict.fromkeys(body.job_ids):
            stored = found_jobs.get(job_id)
            if stored is None:
                raise ApiError(404, "not_found", "Job not found.")
            listings.append(stored.listing)
            if job_id == body.focus_job_id:
                focus = stored.listing
        for target_id in dict.fromkeys(body.target_ids):
            target = found_targets.get(target_id)
            if target is None:
                raise ApiError(404, "not_found", "Target not found.")
            listing = as_listing(target.target)
            listings.append(listing)
            if target_id == body.focus_target_id:
                focus = listing
    skills = [e.skill for e in resume.parsed.skills]
    milestones = build_roadmap(skills, listings, load_learning(), focus)
    return Roadmap(
        milestones=[
            Milestone(
                title=m.title,
                why=m.why,
                resources=[LearningResource(label=r.label, url=r.url) for r in m.resources],
                eta_weeks=m.eta_weeks,
                skill=m.skill,
                demand=f"{m.demand} of {m.of}",
            )
            for m in milestones
        ]
    )
