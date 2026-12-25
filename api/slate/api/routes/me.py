import uuid
from datetime import UTC, date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import AfterValidator, Field
from sqlalchemy import Engine

from slate.api.auth import Principal, current_user, get_engine
from slate.api.errors import ApiError
from slate.api.schemas import ApiModel
from slate.db import users
from slate.db.engine import read_scope, session_scope
from slate.db.models import User
from slate.domain.welcome import latest_today, old_enough

router = APIRouter()

Goal = Literal["intern", "entry", "any"]
# A point of the mouth somebody drew, on the board the face is drawn on (viewBox 23 23 74 70).
Point = tuple[Annotated[float, Field(ge=23, le=97)], Annotated[float, Field(ge=23, le=93)]]


class Me(ApiModel):
    """Who is asking. The date of birth and gender are kept but never sent back."""

    id: uuid.UUID
    email: str | None
    is_anonymous: bool
    welcomed: bool
    name: str | None
    goal: Goal | None
    smile: list[Point] | None


def _one_line(name: str) -> str:
    return " ".join(name.split())


class Welcome(ApiModel):
    name: Annotated[str, AfterValidator(_one_line), Field(min_length=1, max_length=60)]
    born_on: Annotated[date, Field(ge=date(1900, 1, 1))]
    gender: Literal["woman", "man", "non_binary", "private"]
    goal: Goal | None = None
    smile: Annotated[list[Point], Field(min_length=2, max_length=40)] | None = None


def _me(principal: Principal, row: User | None) -> Me:
    return Me.model_validate(
        {
            "id": principal.id,
            "email": principal.email,
            "is_anonymous": principal.is_anonymous,
            "welcomed": row is not None and row.welcomed_at is not None,
            "name": row and row.name,
            "goal": row and row.goal,
            "smile": row and row.smile,
        }
    )


@router.get("/me", response_model=Me)
def me(principal: Principal = Depends(current_user), engine: Engine = Depends(get_engine)) -> Me:
    with read_scope(engine) as session:
        return _me(principal, users.get(session, principal.id))


@router.put("/me/welcome", response_model=Me)
def welcome(
    body: Welcome, principal: Principal = Depends(current_user), engine: Engine = Depends(get_engine)
) -> Me:
    today = latest_today(datetime.now(UTC))
    if body.born_on > today:
        raise ApiError(422, "invalid_date", "Pick a date that has been.")
    if not old_enough(body.born_on, today):
        raise ApiError(403, "too_young", "Slate is for people who are 18 or older.")
    with session_scope(engine) as session:
        users.welcome(
            session,
            principal.id,
            name=body.name,
            born_on=body.born_on,
            gender=body.gender,
            goal=body.goal,
            smile=body.smile,
        )
    with session_scope(engine) as session:
        return _me(principal, users.get(session, principal.id))
