import uuid
from dataclasses import replace
from datetime import datetime
from typing import Any, Literal, cast

from fastapi import APIRouter, Depends, Response
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from slate.api.auth import (
    Principal,
    get_engine,
    get_follow_up_llm,
    get_resume_llm,
    get_speaker,
    require_account,
)
from slate.api.errors import ApiError
from slate.api.schemas import ApiModel
from slate.db import interviews, jobs, llm_calls, resumes, speech_calls, targets
from slate.db.engine import read_scope, session_scope
from slate.domain import interview as domain
from slate.domain.interview_plan import JobContext, plan_by_rules
from slate.domain.requirements import from_json
from slate.domain.targets import as_listing
from slate.llm.client import LLMClient
from slate.llm.interview_follow_up import write_follow_up
from slate.llm.interview_questions import write_questions
from slate.speech import Speaker, SpeechUnavailable

router = APIRouter(tags=["interview"])

Mode = Literal["text", "voice"]


class StartInterview(ApiModel):
    # With a job, the bank its later questions come from when the job's own title names none.
    target_role: str
    mode: Mode
    resume_id: uuid.UUID | None = None
    # The job to practise for, at most one: a listing, or a job the person added.
    job_id: uuid.UUID | None = None
    target_id: uuid.UUID | None = None


class AnswerInterview(ApiModel):
    answer: str
    # The position of the question being answered (currentQuestion.position). When it is not the
    # pending question, the answer is refused with 409, so a repeated submit cannot answer the next one.
    position: int
    # Passed through unparsed so the domain reports invalid metrics with its own error code.
    delivery_metrics: dict[str, Any] | None = None


class SpeakInterview(ApiModel):
    position: int
    part: Literal["question", "call", "review"]
    voice: str


class SpeechState(ApiModel):
    voices: list[str]


class InterviewQuestion(ApiModel):
    position: int
    question: str
    topic: str
    is_follow_up: bool
    # What in the job or the resume the question rests on. Null for one from the role's own bank.
    why: str | None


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
    why: str | None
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
    # How many questions the whole interview has.
    question_count: int
    turns: list[InterviewTurn]
    # Null once the interview has ended, by itself after the last answer or by the person.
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
    llm: LLMClient | None = Depends(get_resume_llm),  # the fast model: the person is waiting to begin
) -> InterviewSession:
    if body.job_id is not None and body.target_id is not None:
        raise ApiError(422, "invalid_request", "Give at most one of jobId and targetId.")
    with read_scope(engine) as session:
        job = _job(session, principal.id, body)
        role = body.target_role if job is None else job.title
        role_key = _role_key(body.target_role, job)
        facts = None
        if body.resume_id is not None:
            resume = resumes.get(session, principal.id, body.resume_id)
            if resume is None:
                raise ApiError(404, "not_found", "Resume not found.")
            facts = domain.bounded_resume_facts(resume.parsed)
        past = interviews.ended_for_role(session, principal.id, role_key)
        weak_areas = list(dict.fromkeys(area for p in past for area in domain.build_feedback(p).weak_areas))
        asked = interviews.answered_questions(session, principal.id, role_key)
    plan = None
    if llm is not None:
        with session_scope(engine) as session:
            written = llm_calls.reserve(
                session, principal.id, anonymous=principal.is_anonymous, purpose="interview_questions"
            )
        # The model call runs outside any transaction.
        if written:
            plan = write_questions(role, job, facts, weak_areas[:5], asked, llm)
    started = domain.start_session(
        role,
        body.mode,
        weak_areas,
        plan=plan or plan_by_rules(role, job, facts),
        role_key=role_key,
        coach_mode=domain.MIXED_COACH if plan else domain.COACH_MODE,
    )
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        if body.resume_id is not None and resumes.get(session, principal.id, body.resume_id) is None:
            raise ApiError(404, "not_found", "Resume not found.")  # deleted while the questions were written
        stored = interviews.create(session, principal.id, started, body.resume_id)
    return _session_out(stored)


def _job(session: Session, user_id: uuid.UUID, body: StartInterview) -> JobContext | None:
    if body.job_id is not None:
        found = jobs.get(session, body.job_id)
        if found is None:
            raise ApiError(404, "not_found", "Job not found.")
        return JobContext(found.listing.title, found.listing.company, found.listing.skills)
    if body.target_id is not None:
        stored = targets.get(session, user_id, body.target_id)
        if stored is None:
            raise ApiError(404, "not_found", "Target not found.")
        target = stored.target
        requirements = from_json(stored.requirements).items if stored.requirements else ()
        return JobContext(
            title=target.title,
            company=target.organization,
            skills=as_listing(target).skills,
            requirements=tuple(r.quote for r in requirements),
            text=target.raw_text,
        )
    return None


def _role_key(target_role: str, job: JobContext | None) -> str:
    """The bank the later questions come from. A job may have none: then the general one."""
    if job is None:
        return domain.resolve_role(target_role)
    for name in (job.title, target_role):
        try:
            return domain.resolve_role(name)
        except domain.InterviewError:
            continue
    return domain.GENERAL_KEY


@router.post("/interview/{interview_id}/answer", response_model=InterviewSession)
def answer_interview(
    interview_id: uuid.UUID,
    body: AnswerInterview,
    principal: Principal = Depends(require_account),
    engine: Engine = Depends(get_engine),
    llm: LLMClient | None = Depends(get_follow_up_llm),
) -> InterviewSession:
    with read_scope(engine) as session:
        before = _pending(session, principal.id, interview_id, body.position)
    # Refuses a bad answer before the model is asked anything.
    domain.answer_question(before, body.answer, body.delivery_metrics)
    follow_up = None
    if llm is not None and domain.follow_up_is_next(before):
        with session_scope(engine) as session:
            may_write = llm_calls.reserve(
                session, principal.id, anonymous=principal.is_anonymous, purpose=llm_calls.FOLLOW_UP
            )
        # The model call runs outside any transaction.
        if may_write:
            follow_up = write_follow_up(before, body.answer.strip(), llm)
    with session_scope(engine) as session:
        resumes.lock_user(session, principal.id)
        current = _pending(session, principal.id, interview_id, body.position)
        asked = interviews.answered_questions(session, principal.id, current.role_key, besides=interview_id)
        updated = domain.answer_question(current, body.answer, body.delivery_metrics, asked, follow_up)
        if follow_up is not None and updated.turns[-1].question == follow_up:
            updated = replace(updated, coach_mode=domain.MIXED_COACH)
        try:
            stored = interviews.record_answer(session, principal.id, interview_id, updated)
        except interviews.TurnNotPending:
            raise _turn_answered() from None
    return _session_out(stored)


def _pending(session: Session, user_id: uuid.UUID, interview_id: uuid.UUID, position: int) -> domain.Session:
    """The interview, when `position` is the question it waits on. An ended one is the domain's to refuse."""
    stored = interviews.get(session, user_id, interview_id)
    if stored is None:
        raise _not_found()
    if domain.current_turn(stored.session) is not None and position != len(stored.session.turns) - 1:
        raise _turn_answered()
    return stored.session


@router.get("/speech", response_model=SpeechState)
def speech_state(
    _: Principal = Depends(require_account), speaker: Speaker | None = Depends(get_speaker)
) -> SpeechState:
    return SpeechState(voices=speaker.voices if speaker else [])


@router.post("/interview/{interview_id}/speech", response_class=Response)
def speak_interview(
    interview_id: uuid.UUID,
    body: SpeakInterview,
    principal: Principal = Depends(require_account),
    engine: Engine = Depends(get_engine),
    speaker: Speaker | None = Depends(get_speaker),
) -> Response:
    """Sound of what the interview itself says. No other words can be sent to be spoken."""
    with session_scope(engine) as session:
        stored = interviews.get(session, principal.id, interview_id)
        words = stored and domain.spoken_words(stored.session, body.position, body.part)
        if not words or (speaker and body.voice not in speaker.voices):
            raise _not_found()
        allowed = speaker is not None and speech_calls.reserve(session, principal.id, len(words))
    if speaker is None or not allowed:
        raise _no_speech()
    try:
        return Response(speaker.speak(words, body.voice), media_type="audio/mpeg")  # outside any transaction
    except SpeechUnavailable:
        raise _no_speech() from None


def _no_speech() -> ApiError:
    return ApiError(503, "speech_unavailable", "The natural voice is not available right now.")


@router.delete("/interview/{interview_id}", status_code=204)
def delete_interview(
    interview_id: uuid.UUID,
    principal: Principal = Depends(require_account),
    engine: Engine = Depends(get_engine),
) -> None:
    with session_scope(engine) as session:
        if not interviews.delete(session, principal.id, interview_id):
            raise _not_found()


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
            reviews=[_turn_out(positions[t.question], t, stored.session) for t in feedback.answer_reviews],
            coach_mode=feedback.coach_mode,
            carried_weak_areas=list(feedback.carried_weak_areas),
        ),
    )


@router.get("/interview", response_model=list[InterviewListItem])
def list_interviews(
    principal: Principal = Depends(require_account), engine: Engine = Depends(get_engine)
) -> list[InterviewListItem]:
    with read_scope(engine) as session:
        items = interviews.list_for_user(session, principal.id)
    return [InterviewListItem.model_validate(item, from_attributes=True) for item in items]


@router.get("/interview/{interview_id}", response_model=InterviewSession)
def get_interview(
    interview_id: uuid.UUID,
    principal: Principal = Depends(require_account),
    engine: Engine = Depends(get_engine),
) -> InterviewSession:
    with read_scope(engine) as session:
        stored = interviews.get(session, principal.id, interview_id)
    if stored is None:
        raise _not_found()
    return _session_out(stored)


def _why(turn: domain.Turn, session: domain.Session) -> str | None:
    planned = session.planned(turn.question)
    return None if planned is None else planned.why


def _turn_out(position: int, turn: domain.Turn, session: domain.Session) -> InterviewTurn:
    review = turn.review
    metrics = turn.delivery_metrics
    delivery = turn.delivery
    return InterviewTurn(
        position=position,
        question=turn.question,
        topic=turn.topic,
        is_follow_up=turn.is_follow_up,
        why=_why(turn, session),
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
        question_count=max(domain.QUESTIONS, len(s.turns)),
        turns=[_turn_out(i, t, s) for i, t in enumerate(s.turns)],
        current_question=None
        if pending is None
        else InterviewQuestion(
            position=position,
            question=pending.question,
            topic=pending.topic,
            is_follow_up=pending.is_follow_up,
            why=_why(pending, s),
        ),
    )
