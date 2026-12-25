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
# Questions written from an answer are small and come seven to an interview, so they have limits of their own.
FOLLOW_UP = "interview_follow_up"
FOLLOW_UPS_PER_DAY = 70
FOLLOW_UPS_GLOBAL_PER_DAY = 700

# One lock for the app-wide count, so two requests cannot both take the last call of the day.
_GLOBAL_LOCK = 7_301_908_208


def reserve(
    session: Session, user_id: uuid.UUID, *, anonymous: bool, purpose: str = "resume_extract"
) -> bool:
    """Record one model call for this user if every limit allows it. Call inside a short transaction."""
    session.execute(text("select pg_advisory_xact_lock(:key)"), {"key": _GLOBAL_LOCK})
    follow_up = purpose == FOLLOW_UP

    day, hour = func.now() - timedelta(days=1), func.now() - timedelta(hours=1)
    mine = LlmCall.user_id == user_id
    # One query for every count, because the lock above holds up every other caller until the commit.
    everyone_today, today, this_hour = session.execute(
        select(
            func.count(),
            func.count().filter(mine),
            func.count().filter(mine, LlmCall.created_at > hour),
        ).where(
            LlmCall.created_at > day,
            LlmCall.purpose == FOLLOW_UP if follow_up else LlmCall.purpose != FOLLOW_UP,
        )
    ).one()
    if follow_up:
        allowed = everyone_today < FOLLOW_UPS_GLOBAL_PER_DAY and today < FOLLOW_UPS_PER_DAY
    elif anonymous:
        allowed = everyone_today < GLOBAL_PER_DAY and today < GUEST_PER_DAY
    else:
        allowed = everyone_today < GLOBAL_PER_DAY and today < ACCOUNT_PER_DAY and this_hour < ACCOUNT_PER_HOUR
    if not allowed:
        return False
    session.add(LlmCall(id=uuid.uuid4(), user_id=user_id, purpose=purpose))
    session.flush()
    return True
