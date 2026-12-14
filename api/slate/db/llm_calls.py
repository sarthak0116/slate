"""Usage limits for model calls, counted in the database so they hold across processes and restarts.

A refused reservation records nothing; the caller then uses the deterministic path instead.
"""

import uuid
from datetime import timedelta

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from slate.db.models import LlmCall

GUEST_PER_DAY = 3
ACCOUNT_PER_HOUR = 10
ACCOUNT_PER_DAY = 30
GLOBAL_PER_DAY = 300

# One lock for the app-wide count, so two requests cannot both take the last call of the day.
_GLOBAL_LOCK = 7_301_908_208


def reserve(
    session: Session, user_id: uuid.UUID, *, anonymous: bool, purpose: str = "resume_extract"
) -> bool:
    """Record one model call for this user if every limit allows it. Call inside a short transaction."""
    session.execute(text("select pg_advisory_xact_lock(:key)"), {"key": _GLOBAL_LOCK})

    def since(window: timedelta, user: uuid.UUID | None) -> int:
        query = select(func.count()).select_from(LlmCall).where(LlmCall.created_at > func.now() - window)
        if user is not None:
            query = query.where(LlmCall.user_id == user)
        return session.scalar(query) or 0

    day, hour = timedelta(days=1), timedelta(hours=1)
    if since(day, None) >= GLOBAL_PER_DAY:
        return False
    if anonymous and since(day, user_id) >= GUEST_PER_DAY:
        return False
    if not anonymous and (since(hour, user_id) >= ACCOUNT_PER_HOUR or since(day, user_id) >= ACCOUNT_PER_DAY):
        return False
    session.add(LlmCall(id=uuid.uuid4(), user_id=user_id, purpose=purpose))
    session.flush()
    return True
