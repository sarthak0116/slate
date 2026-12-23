import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import Engine

from slate.api.auth import Principal, current_user, get_engine
from slate.api.errors import ApiError
from slate.api.schemas import ApiModel
from slate.db import jobs, resumes
from slate.db.engine import session_scope
from slate.domain.jobs import Freshness, search_jobs

router = APIRouter(tags=["jobs"])


class JobCard(ApiModel):
    id: uuid.UUID
    title: str
    company: str
    location: str
    deadline: str | None
    url: str
    # The match fields are null when no resumeId is given: nothing was matched.
    match_score: float | None
    # Orders roles by fit; not a number to show.
    fit_rank: float | None
    matched_skills: list[str] | None
    missing_skills: list[str] | None
    reason: str | None
    freshness: Freshness
    level: Literal["intern", "entry"]
    # Where it came from, e.g. "Stripe careers page" or "Adzuna".
    source_name: str
    posted_at: datetime | None


@router.get("/jobs", response_model=list[JobCard])
def search(
    query: str = "",
    location: str = "",
    resume_id: Annotated[uuid.UUID | None, Query(alias="resumeId")] = None,
    principal: Principal = Depends(current_user),
    engine: Engine = Depends(get_engine),
) -> list[JobCard]:
    with session_scope(engine) as session:
        skills: list[str] = []
        if resume_id is not None:
            resume = resumes.get(session, principal.id, resume_id)
            if resume is None:
                raise ApiError(404, "not_found", "Resume not found.")
            skills = [e.skill for e in resume.parsed.skills]
        stored = jobs.list_listings(session)
    ids = {(s.listing.source, s.listing.source_id): s.id for s in stored}
    cards = search_jobs(
        query,
        location,
        skills,
        [s.listing for s in stored],
        datetime.now(UTC),
        newest_first=resume_id is None,
    )
    matched = resume_id is not None
    return [
        JobCard(
            id=ids[(c.source, c.source_id)],
            title=c.title,
            company=c.company,
            location=c.location,
            deadline=c.deadline,
            url=c.url,
            match_score=c.match_score if matched else None,
            fit_rank=c.fit_rank if matched else None,
            matched_skills=list(c.matched_skills) if matched else None,
            missing_skills=list(c.missing_skills) if matched else None,
            reason=c.reason if matched else None,
            freshness=c.freshness,
            level=c.level,
            source_name=c.source_name,
            posted_at=c.posted_at,
        )
        for c in cards
    ]
