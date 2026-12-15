"""The hourly limit on job links a user asks Slate to read. Every link read costs an outbound fetch."""

import uuid
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from slate.db import resumes
from slate.db.models import LinkCheck

PER_HOUR = 10


def reserve(session: Session, user_id: uuid.UUID) -> bool:
    """Record one link check if the user is under the limit. Call inside a short transaction."""
    resumes.lock_user(session, user_id)
    since = func.now() - timedelta(hours=1)
    used = session.scalar(
        select(func.count())
        .select_from(LinkCheck)
        .where(LinkCheck.user_id == user_id, LinkCheck.created_at > since)
    )
    if (used or 0) >= PER_HOUR:
        return False
    session.add(LinkCheck(id=uuid.uuid4(), user_id=user_id))
    return True
