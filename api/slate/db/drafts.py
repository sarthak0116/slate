"""Drafts and their approval events. Every query takes the owner's id and filters by it.

Draft rows are immutable and events are append-only. Status is never stored: it is computed
from the events by the domain's draft_status.
"""

import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from typing import cast

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.orm import Session

from slate.db.models import ApprovalEvent as EventRow
from slate.db.models import Draft as DraftRow
from slate.domain.approvals import ApprovalEvent, Decision, Status, draft_status
from slate.domain.drafts import Draft, Mode, content_sha256
from slate.domain.grounding import Violation
from slate.domain.targets import drafts_needing_reset


@dataclass(frozen=True)
class StoredDraft:
    # The domain draft. Its target_id is the context it was built for: the target or the job.
    draft: Draft
    target_id: uuid.UUID | None
    job_id: uuid.UUID | None
    created_at: datetime
    events: tuple[ApprovalEvent, ...]

    @property
    def id(self) -> uuid.UUID:
        return self.draft.id

    @property
    def status(self) -> Status:
        return draft_status(self.events, self.draft)


def now(session: Session) -> datetime:
    """The database clock, read at call time rather than at transaction start, so events recorded
    after lock_user are ordered by when they were decided."""
    at: datetime = session.execute(select(func.clock_timestamp())).scalar_one()
    return at


def count_roots(session: Session, user_id: uuid.UUID) -> int:
    """Drafts generated from scratch; edits are not counted."""
    statement = select(func.count()).where(DraftRow.user_id == user_id, DraftRow.parent_id.is_(None))
    return session.execute(statement).scalar_one()


def create(
    session: Session,
    user_id: uuid.UUID,
    draft: Draft,
    *,
    target_id: uuid.UUID | None,
    job_id: uuid.UUID | None,
) -> StoredDraft:
    row = DraftRow(
        id=draft.id,
        user_id=user_id,
        parent_id=draft.parent_id,
        resume_id=draft.resume_id,
        job_id=job_id,
        target_id=target_id,
        mode=draft.mode,
        tailored_resume=draft.tailored_resume,
        cover_note=draft.cover_note,
        content_sha256=draft.content_sha256,
        source_sha256=draft.source_sha256,
        target_sha256=draft.target_sha256,
        ai_generated=draft.ai_generated,
        claims_checked=list(draft.claims_checked),
        skill_gaps=list(draft.skill_gaps),
        violations=[{"code": v.code, "line": v.line, "detail": v.detail} for v in draft.violations],
    )
    session.add(row)
    session.flush()
    return _stored(row, ())


def get(session: Session, user_id: uuid.UUID, draft_id: uuid.UUID) -> StoredDraft | None:
    found = _load(session, user_id, DraftRow.id == draft_id)
    return found[0] if found else None


def list_for_user(session: Session, user_id: uuid.UUID) -> list[StoredDraft]:
    """Newest first."""
    return _load(session, user_id)


def append_event(session: Session, user_id: uuid.UUID, event: ApprovalEvent) -> None:
    session.add(
        EventRow(
            draft_id=event.draft_id,
            user_id=user_id,
            decision=event.decision,
            content_sha256=event.content_sha256,
            created_at=event.at,
        )
    )
    session.flush()


def reset_for_target(
    session: Session, user_id: uuid.UUID, lineage_ids: set[uuid.UUID], current_id: uuid.UUID, at: datetime
) -> tuple[uuid.UUID, ...]:
    """Clear the approval of drafts tied to earlier versions of a target lineage. Call lock_user first."""
    stored = _load(session, user_id, DraftRow.target_id.in_(lineage_ids))
    ids = set(drafts_needing_reset(lineage_ids, current_id, stored))
    return _clear(session, user_id, [s for s in stored if s.id in ids], at)


def reset_for_resume(
    session: Session, user_id: uuid.UUID, lineage_ids: set[uuid.UUID], current_id: uuid.UUID, at: datetime
) -> tuple[uuid.UUID, ...]:
    """Clear the approval of drafts built on earlier versions of a resume lineage. Call lock_user first."""
    stored = _load(session, user_id, DraftRow.resume_id.in_(lineage_ids - {current_id}))
    return _clear(session, user_id, [s for s in stored if s.status == "approved"], at)


def _clear(
    session: Session, user_id: uuid.UUID, stored: list[StoredDraft], at: datetime
) -> tuple[uuid.UUID, ...]:
    # The same "clear" event the domain's edit_draft records for an edited parent.
    for s in stored:
        digest = content_sha256(s.draft.tailored_resume, s.draft.cover_note)
        append_event(session, user_id, ApprovalEvent(s.id, user_id, "clear", digest, at))
    return tuple(s.id for s in stored)


def _load(session: Session, user_id: uuid.UUID, *where: ColumnElement[bool]) -> list[StoredDraft]:
    rows = session.scalars(
        select(DraftRow)
        .where(DraftRow.user_id == user_id, *where)
        .order_by(DraftRow.created_at.desc(), DraftRow.id.desc())
    ).all()
    if not rows:
        return []
    events: dict[uuid.UUID, list[ApprovalEvent]] = {row.id: [] for row in rows}
    for e in session.scalars(
        select(EventRow)
        .where(EventRow.user_id == user_id, EventRow.draft_id.in_(events))
        .order_by(EventRow.id)
    ):
        events[e.draft_id].append(
            ApprovalEvent(e.draft_id, e.user_id, cast(Decision, e.decision), e.content_sha256, e.created_at)
        )
    return [_stored(row, tuple(events[row.id])) for row in rows]


def _stored(row: DraftRow, events: Iterable[ApprovalEvent]) -> StoredDraft:
    context_id = row.target_id or row.job_id
    assert context_id is not None  # the drafts_one_context constraint
    draft = Draft(
        id=row.id,
        parent_id=row.parent_id,
        resume_id=row.resume_id,
        target_id=context_id,
        mode=cast(Mode, row.mode),
        tailored_resume=row.tailored_resume,
        cover_note=row.cover_note,
        content_sha256=row.content_sha256,
        source_sha256=row.source_sha256,
        target_sha256=row.target_sha256,
        ai_generated=row.ai_generated,
        claims_checked=tuple(row.claims_checked),
        skill_gaps=tuple(row.skill_gaps),
        violations=tuple(Violation(**v) for v in row.violations),
    )
    return StoredDraft(draft, row.target_id, row.job_id, row.created_at, tuple(events))
