"""The person's own row: whether they have been welcomed, and what they told Slate then."""

import uuid
from datetime import date

from sqlalchemy import func, update
from sqlalchemy.orm import Session

from slate.db.models import User


def get(session: Session, user_id: uuid.UUID) -> User | None:
    return session.get(User, user_id)


def welcome(
    session: Session,
    user_id: uuid.UUID,
    *,
    name: str,
    born_on: date,
    gender: str,
    goal: str | None,
    smile: list[tuple[float, float]] | None,
) -> None:
    """Keeps the answers. Doing it again, after an answer that never arrived, changes nothing else."""
    session.execute(
        update(User)
        .where(User.id == user_id)
        .values(
            name=name,
            born_on=born_on,
            gender=gender,
            goal=goal,
            smile=smile,
            welcomed_at=func.coalesce(User.welcomed_at, func.now()),
        )
    )
