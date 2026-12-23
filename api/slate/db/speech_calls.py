"""A daily share of the natural voice for each person, so that one cannot use up everybody's credits."""

import uuid
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from slate.db import resumes
from slate.db.models import SpeechCall

CHARACTERS_PER_DAY = 4_000  # two or three interviews


def reserve(session: Session, user_id: uuid.UUID, characters: int) -> bool:
    """Record the characters if they fit in the person's share. Call inside a short transaction."""
    resumes.lock_user(session, user_id)
    since = func.now() - timedelta(days=1)
    used = session.scalar(
        select(func.sum(SpeechCall.characters)).where(
            SpeechCall.user_id == user_id, SpeechCall.created_at > since
        )
    )
    if (used or 0) + characters > CHARACTERS_PER_DAY:
        return False
    session.add(SpeechCall(id=uuid.uuid4(), user_id=user_id, characters=characters))
    return True
