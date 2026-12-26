"""Mock interviews. Every query takes the owner's id and filters by it."""

import uuid
from collections.abc import Sequence
from dataclasses import asdict, dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import delete as sql_delete
from sqlalchemy import func, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.orm import Session

from slate.db.models import InterviewSession, InterviewTurn
from slate.domain import interview as domain


class TurnNotPending(Exception):
    """The turn to answer is already answered, or is not in one of this user's interviews."""


@dataclass(frozen=True)
class StoredInterview:
    id: uuid.UUID
    resume_id: uuid.UUID | None
    created_at: datetime
    ended_at: datetime | None
    session: domain.Session


@dataclass(frozen=True)
class InterviewListItem:
    id: uuid.UUID
    role: str
    mode: str
    ended: bool
    created_at: datetime
    # Null until the interview has an answer.
    average_score: float | None


def create(
    session: Session, user_id: uuid.UUID, interview: domain.Session, resume_id: uuid.UUID | None
) -> StoredInterview:
    row = InterviewSession(
        id=uuid.uuid4(),
        user_id=user_id,
        role=interview.role,
        role_key=interview.role_key,
        mode=interview.mode,
        resume_id=resume_id,
        coach_mode=interview.coach_mode,
        carried_weak_areas=list(interview.carried_weak_areas),
        plan=[
            {
                "text": q.text,
                "topic": q.topic,
                "why": q.why,
                "deep_dives": [{"ask": d.ask, "when": sorted(d.when)} for d in q.deep_dives],
            }
            for q in interview.plan
        ]
        or None,
    )
    session.add(row)
    session.flush()
    session.add_all(_turn_row(row.id, i, turn) for i, turn in enumerate(interview.turns))
    session.flush()
    return StoredInterview(row.id, resume_id, row.created_at, None, interview)


def get(session: Session, user_id: uuid.UUID, interview_id: uuid.UUID) -> StoredInterview | None:
    statement = select(InterviewSession).where(
        InterviewSession.id == interview_id, InterviewSession.user_id == user_id
    )
    rows = _load(session, session.scalars(statement).all())
    return rows[0] if rows else None


def ended_for_role(session: Session, user_id: uuid.UUID, role_key: str) -> list[domain.Session]:
    """This user's ended interviews for the role key, newest first."""
    statement = (
        select(InterviewSession)
        .where(
            InterviewSession.user_id == user_id,
            InterviewSession.role_key == role_key,
            InterviewSession.ended_at.is_not(None),
        )
        .order_by(InterviewSession.created_at.desc(), InterviewSession.ended_at.desc())
    )
    return [stored.session for stored in _load(session, session.scalars(statement).all())]


def answered_questions(
    session: Session, user_id: uuid.UUID, role_key: str, *, besides: uuid.UUID | None = None
) -> list[str]:
    """The questions this user answered in their interviews for the role key, oldest first."""
    statement = (
        select(InterviewTurn.question)
        .join(InterviewSession, InterviewTurn.session_id == InterviewSession.id)
        .where(
            InterviewSession.user_id == user_id,
            InterviewSession.role_key == role_key,
            InterviewTurn.answer.is_not(None),
        )
        .order_by(InterviewSession.created_at, InterviewTurn.position)
    )
    if besides is not None:
        statement = statement.where(InterviewSession.id != besides)
    return list(session.scalars(statement))


def list_for_user(session: Session, user_id: uuid.UUID) -> list[InterviewListItem]:
    statement = (
        select(
            InterviewSession.id,
            InterviewSession.role,
            InterviewSession.mode,
            InterviewSession.ended_at,
            InterviewSession.created_at,
            func.sum(InterviewTurn.score),
            func.count(InterviewTurn.score),
        )
        .join(InterviewTurn, InterviewTurn.session_id == InterviewSession.id)
        .where(InterviewSession.user_id == user_id)
        .group_by(InterviewSession.id)
        .order_by(InterviewSession.created_at.desc())
    )
    return [
        InterviewListItem(
            id=id_,
            role=role,
            mode=mode,
            ended=ended_at is not None,
            created_at=created_at,
            # The same rounding as domain.build_feedback.
            average_score=None if total is None else round(total / answered, 1),
        )
        for id_, role, mode, ended_at, created_at, total, answered in session.execute(statement)
    ]


def record_answer(
    session: Session, user_id: uuid.UUID, interview_id: uuid.UUID, answered: domain.Session
) -> StoredInterview:
    """Store the result of domain.answer_question: the newly answered turn, and the next one or the end.

    Only a pending turn is written, so an answered turn is never overwritten. Call lock_user first.
    """
    position = len(answered.turns) - (1 if answered.ended else 2)
    turn = answered.turns[position]
    assert turn.review is not None
    owned = select(InterviewSession.id).where(
        InterviewSession.id == interview_id, InterviewSession.user_id == user_id
    )
    statement = (
        update(InterviewTurn)
        .where(
            InterviewTurn.session_id.in_(owned),
            InterviewTurn.position == position,
            InterviewTurn.answer.is_(None),
        )
        .values(_answer_values(turn))
    )
    result = session.execute(statement)
    assert isinstance(result, CursorResult)
    if result.rowcount != 1:
        raise TurnNotPending()
    values: dict[str, Any] = {"mode": answered.mode, "coach_mode": answered.coach_mode}
    if answered.ended:
        values["ended_at"] = func.now()
    else:
        session.add(_turn_row(interview_id, position + 1, answered.turns[-1]))
    saved = session.execute(
        update(InterviewSession)
        .where(InterviewSession.id.in_(owned))
        .values(values)
        .returning(InterviewSession.resume_id, InterviewSession.created_at, InterviewSession.ended_at)
    ).one()
    session.flush()
    return StoredInterview(interview_id, saved.resume_id, saved.created_at, saved.ended_at, answered)


def end(session: Session, user_id: uuid.UUID, interview_id: uuid.UUID) -> StoredInterview | None:
    """End the interview. Ending it again keeps the first end time."""
    session.execute(
        update(InterviewSession)
        .where(
            InterviewSession.id == interview_id,
            InterviewSession.user_id == user_id,
            InterviewSession.ended_at.is_(None),
        )
        .values(ended_at=func.now())
    )
    return get(session, user_id, interview_id)


def delete(session: Session, user_id: uuid.UUID, interview_id: uuid.UUID) -> bool:
    """Delete the interview with its answers and scores. False when the person has no such interview."""
    result = session.execute(
        sql_delete(InterviewSession)
        .where(InterviewSession.id == interview_id, InterviewSession.user_id == user_id)
        .returning(InterviewSession.id)
    )
    return result.first() is not None


def _answer_values(turn: domain.Turn) -> dict[str, Any]:
    assert turn.review is not None
    review = asdict(turn.review)
    return {
        "answer": turn.answer,
        "score": review.pop("score"),
        "review": review,
        "delivery_metrics": None if turn.delivery_metrics is None else asdict(turn.delivery_metrics),
        "delivery": None if turn.delivery is None else asdict(turn.delivery),
    }


def _turn_row(interview_id: uuid.UUID, position: int, turn: domain.Turn) -> InterviewTurn:
    row = InterviewTurn(
        id=uuid.uuid4(),
        session_id=interview_id,
        position=position,
        question=turn.question,
        topic=turn.topic,
        is_follow_up=turn.is_follow_up,
    )
    if turn.answer is not None:
        for key, value in _answer_values(turn).items():
            setattr(row, key, value)
    return row


def _load(session: Session, rows: Sequence[InterviewSession]) -> list[StoredInterview]:
    if not rows:
        return []
    turn_rows = session.scalars(
        select(InterviewTurn)
        .where(InterviewTurn.session_id.in_([row.id for row in rows]))
        .order_by(InterviewTurn.session_id, InterviewTurn.position)
    )
    turns: dict[uuid.UUID, list[domain.Turn]] = {row.id: [] for row in rows}
    for turn in turn_rows:
        turns[turn.session_id].append(_turn(turn))
    return [
        StoredInterview(
            id=row.id,
            resume_id=row.resume_id,
            created_at=row.created_at,
            ended_at=row.ended_at,
            session=domain.Session(
                role=row.role,
                role_key=row.role_key,
                mode=row.mode,
                carried_weak_areas=tuple(row.carried_weak_areas),
                turns=tuple(turns[row.id]),
                ended=row.ended_at is not None,
                coach_mode=row.coach_mode,
                plan=tuple(_planned(q) for q in row.plan or ()),
            ),
        )
        for row in rows
    ]


def _planned(data: dict[str, Any]) -> domain.Question:
    dives = tuple(domain.DeepDive(d["ask"], frozenset(d["when"])) for d in data["deep_dives"])
    return domain.Question(data["text"], data["topic"], dives, data["why"])


def _turn(row: InterviewTurn) -> domain.Turn:
    review = None
    if row.review is not None:
        assert row.score is not None
        data = row.review
        review = domain.AnswerReview(
            score=row.score,
            reasons=tuple(data["reasons"]),
            feedback=data["feedback"],
            strengths=tuple(data["strengths"]),
            improvements=tuple(data["improvements"]),
            follow_up=data["follow_up"],
        )
    metrics = None if row.delivery_metrics is None else domain.DeliveryMetrics(**row.delivery_metrics)
    delivery = None
    if row.delivery is not None:
        data = row.delivery
        delivery = domain.DeliveryEstimate(
            score=data["score"],
            note=data["note"],
            improvements=tuple(data["improvements"]),
            method=data["method"],
        )
    return domain.Turn(
        question=row.question,
        topic=row.topic,
        is_follow_up=row.is_follow_up,
        answer=row.answer,
        review=review,
        delivery_metrics=metrics,
        delivery=delivery,
    )
