import uuid
from datetime import UTC, datetime
from typing import Annotated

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
    matched_skills: list[str] | None
    missing_skills: list[str] | None
    reason: str | None
    freshness: Freshness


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
    cards = search_jobs(query, location, skills, [s.listing for s in stored], datetime.now(UTC))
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
            matched_skills=list(c.matched_skills) if matched else None,
            missing_skills=list(c.missing_skills) if matched else None,
            reason=c.reason if matched else None,
            freshness=c.freshness,
        )
        for c in cards
    ]
