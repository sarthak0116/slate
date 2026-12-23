import uuid
from datetime import datetime
from typing import Any, Literal, cast

from fastapi import APIRouter, Depends
from sqlalchemy import Engine

from slate.api.auth import Principal, get_engine, require_account
from slate.api.errors import ApiError
from slate.api.schemas import ApiModel
from slate.db import interviews, resumes
from slate.db.engine import session_scope
from slate.domain import interview as domain

router = APIRouter(tags=["interview"])

Mode = Literal["text", "voice"]


class StartInterview(ApiModel):
    target_role: str
    mode: Mode
    resume_id: uuid.UUID | None = None


class AnswerInterview(ApiModel):
    answer: str
    # The position of the question being answered (currentQuestion.position). When it is not the
    # pending question, the answer is refused with 409, so a repeated submit cannot answer the next one.
    position: int
    # Passed through unparsed so the domain reports invalid metrics with its own error code.
    delivery_metrics: dict[str, Any] | None = None


class InterviewQuestion(ApiModel):
    position: int
    question: str
    topic: str
    is_follow_up: bool


class AnswerReview(ApiModel):
    score: int
    reasons: list[str]
    feedback: str
    strengths: list[str]
    improvements: list[str]
    follow_up: str | None


class DeliveryMetrics(ApiModel):
    words_per_minute: float
    pause_ratio: float
    filler_words: int
    volume_variation: float
    pitch_range: float


class DeliveryEstimate(ApiModel):
    score: int
    note: str
    improvements: list[str]
    method: str


class InterviewTurn(ApiModel):
    position: int
    question: str
    topic: str
    is_follow_up: bool
    answer: str | None
    review: AnswerReview | None
    delivery_metrics: DeliveryMetrics | None
    delivery: DeliveryEstimate | None


class InterviewSession(ApiModel):
    id: uuid.UUID
    role: str
    role_key: str
    mode: Mode
    coach_mode: str
    carried_weak_areas: list[str]
    ended: bool
    turns: list[InterviewTurn]
    # Null once the interview has ended.
    current_question: InterviewQuestion | None


class InterviewFeedback(ApiModel):
    summary: str
    average_score: float
    weak_areas: list[str]
    strengths: list[str]
    improvements: list[str]
    reviews: list[InterviewTurn]
    coach_mode: str
    carried_weak_areas: list[str]


class InterviewEnd(ApiModel):
    session: InterviewSession
    feedback: InterviewFeedback


class InterviewListItem(ApiModel):
    id: uuid.UUID
    role: str
    mode: Mode
    ended: bool
    created_at: datetime
    # Null until the interview has an answer.
    average_score: float | None


def _not_found() -> ApiError:
    return ApiError(404, "not_found", "Interview not found.")


def _turn_answered() -> ApiError:
    return ApiError(409, "turn_answered", "This question was already answered. Reload the interview.")


@router.post("/interview/mock", response_model=InterviewSession, status_code=201)
def start_interview(
    body: StartInterview,
    principal: Principal = Depends(require_account),
    engine: Engine = Depends(get_engine),
) -> InterviewSession:
    role_key = domain.resolve_role(body.target_role)
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        if body.resume_id is not None and resumes.get(session, principal.id, body.resume_id) is None:
            raise ApiError(404, "not_found", "Resume not found.")
        past = interviews.ended_for_role(session, principal.id, role_key)
        weak_areas = [area for p in past for area in domain.build_feedback(p).weak_areas]
        asked = interviews.answered_questions(session, principal.id, role_key)
        started = domain.start_session(body.target_role, body.mode, weak_areas, asked)
        stored = interviews.create(session, principal.id, started, body.resume_id)
    return _session_out(stored)


@router.post("/interview/{interview_id}/answer", response_model=InterviewSession)
def answer_interview(
    interview_id: uuid.UUID,
    body: AnswerInterview,
    principal: Principal = Depends(require_account),
    engine: Engine = Depends(get_engine),
) -> InterviewSession:
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        stored = interviews.get(session, principal.id, interview_id)
        if stored is None:
            raise _not_found()
        pending = domain.current_turn(stored.session)
        if pending is not None and body.position != len(stored.session.turns) - 1:
            raise _turn_answered()
        asked = interviews.answered_questions(
            session, principal.id, stored.session.role_key, besides=interview_id
        )
        updated = domain.answer_question(stored.session, body.answer, body.delivery_metrics, asked)
        try:
            stored = interviews.record_answer(session, principal.id, interview_id, updated)
        except interviews.TurnNotPending:
            raise _turn_answered() from None
    return _session_out(stored)


@router.post("/interview/{interview_id}/end", response_model=InterviewEnd)
def end_interview(
    interview_id: uuid.UUID,
    principal: Principal = Depends(require_account),
    engine: Engine = Depends(get_engine),
) -> InterviewEnd:
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        stored = interviews.end(session, principal.id, interview_id)
    if stored is None:
        raise _not_found()
    feedback = domain.build_feedback(stored.session)
    # Questions never repeat within an interview, so a question names its turn.
    positions = {t.question: i for i, t in enumerate(stored.session.turns)}
    return InterviewEnd(
        session=_session_out(stored),
        feedback=InterviewFeedback(
            summary=feedback.summary,
            average_score=feedback.average_score,
            weak_areas=list(feedback.weak_areas),
            strengths=list(feedback.strengths),
            improvements=list(feedback.improvements),
            reviews=[_turn_out(positions[t.question], t) for t in feedback.answer_reviews],
            coach_mode=feedback.coach_mode,
            carried_weak_areas=list(feedback.carried_weak_areas),
        ),
    )


@router.get("/interview", response_model=list[InterviewListItem])
def list_interviews(
    principal: Principal = Depends(require_account), engine: Engine = Depends(get_engine)
) -> list[InterviewListItem]:
    with session_scope(engine) as session:
        items = interviews.list_for_user(session, principal.id)
    return [InterviewListItem.model_validate(item, from_attributes=True) for item in items]


@router.get("/interview/{interview_id}", response_model=InterviewSession)
def get_interview(
    interview_id: uuid.UUID,
    principal: Principal = Depends(require_account),
    engine: Engine = Depends(get_engine),
) -> InterviewSession:
    with session_scope(engine) as session:
        stored = interviews.get(session, principal.id, interview_id)
    if stored is None:
        raise _not_found()
    return _session_out(stored)


def _turn_out(position: int, turn: domain.Turn) -> InterviewTurn:
    review = turn.review
    metrics = turn.delivery_metrics
    delivery = turn.delivery
    return InterviewTurn(
        position=position,
        question=turn.question,
        topic=turn.topic,
        is_follow_up=turn.is_follow_up,
        answer=turn.answer,
        review=None
        if review is None
        else AnswerReview(
            score=review.score,
            reasons=list(review.reasons),
            feedback=review.feedback,
            strengths=list(review.strengths),
            improvements=list(review.improvements),
            follow_up=review.follow_up,
        ),
        delivery_metrics=None
        if metrics is None
        else DeliveryMetrics(
            words_per_minute=metrics.words_per_minute,
            pause_ratio=metrics.pause_ratio,
            filler_words=metrics.filler_words,
            volume_variation=metrics.volume_variation,
            pitch_range=metrics.pitch_range,
        ),
        delivery=None
        if delivery is None
        else DeliveryEstimate(
            score=delivery.score,
            note=delivery.note,
            improvements=list(delivery.improvements),
            method=delivery.method,
        ),
    )


def _session_out(stored: interviews.StoredInterview) -> InterviewSession:
    s = stored.session
    pending = domain.current_turn(s)
    position = len(s.turns) - 1
    return InterviewSession(
        id=stored.id,
        role=s.role,
        role_key=s.role_key,
        mode=cast(Mode, s.mode),
        coach_mode=s.coach_mode,
        carried_weak_areas=list(s.carried_weak_areas),
        ended=s.ended,
        turns=[_turn_out(i, t) for i, t in enumerate(s.turns)],
        current_question=None
        if pending is None
        else InterviewQuestion(
            position=position,
            question=pending.question,
            topic=pending.topic,
            is_follow_up=pending.is_follow_up,
        ),
    )
