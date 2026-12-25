import hashlib
import uuid
from dataclasses import replace

from sqlalchemy.orm import Session

from slate.db import drafts, jobs, resumes, targets
from slate.domain.approvals import ApprovalEvent, Decision
from slate.domain.drafts import Draft, ResumeVersion, TargetContext, template_draft
from slate.domain.grounding import Violation
from slate.domain.resume import parse_text
from slate.domain.review import apply_skill_review
from slate.domain.targets import Target, create_target, revise_target
from tests.test_resume_repository import add_user

SOURCE = "Asha Verma\nB.Tech Computer Science, IIITM Gwalior, 2027\nSkills: Python, Git, Excel\n"


def add_resume(db: Session, user_id: uuid.UUID) -> resumes.StoredResume:
    return resumes.create_root(db, user_id, SOURCE, parse_text(SOURCE))


def version(stored: resumes.StoredResume) -> ResumeVersion:
    return ResumeVersion(stored.id, stored.source_text, stored.parsed)


def context(target: Target) -> TargetContext:
    return TargetContext(target.id, target.title, target.organization, target.raw_text, target.raw_sha256)


def add_target(db: Session, user_id: uuid.UUID) -> Target:
    return targets.create(db, user_id, create_target("Analyst", "ExampleCo", "Python and SQL")).target


def add_draft(
    db: Session, user_id: uuid.UUID, resume: resumes.StoredResume, target: Target
) -> drafts.StoredDraft:
    draft = template_draft(version(resume), context(target))
    return drafts.create(db, user_id, draft, target_id=target.id, job_id=None)


def decide(db: Session, user_id: uuid.UUID, stored: drafts.StoredDraft, decision: Decision) -> None:
    event = ApprovalEvent(stored.id, user_id, decision, stored.draft.content_sha256, drafts.now(db))
    drafts.append_event(db, user_id, event)


def status(db: Session, user_id: uuid.UUID, draft_id: uuid.UUID) -> str:
    stored = drafts.get(db, user_id, draft_id)
    assert stored is not None
    return stored.status


def test_create_round_trips_the_domain_draft(db: Session) -> None:
    user_id = add_user(db)
    resume, target = add_resume(db, user_id), add_target(db, user_id)
    draft = replace(
        template_draft(version(resume), context(target)), violations=(Violation("low_overlap", "x", "y"),)
    )
    stored = drafts.create(db, user_id, draft, target_id=target.id, job_id=None)
    assert (stored.draft, stored.target_id, stored.job_id, stored.events) == (draft, target.id, None, ())
    db.expire_all()
    loaded = drafts.get(db, user_id, draft.id)
    assert loaded == stored
    assert loaded.status == "draft"


def test_a_job_draft_keeps_the_job_id_and_no_target(db: Session) -> None:
    user_id = add_user(db)
    resume = add_resume(db, user_id)
    job = jobs.list_listings(db)[0]
    raw = "Skills: python"
    ctx = TargetContext(
        job.id, job.listing.title, job.listing.company, raw, hashlib.sha256(raw.encode()).hexdigest()
    )
    stored = drafts.create(db, user_id, template_draft(version(resume), ctx), target_id=None, job_id=job.id)
    loaded = drafts.get(db, user_id, stored.id)
    assert loaded is not None
    assert (loaded.target_id, loaded.job_id, loaded.draft.target_id) == (None, job.id, job.id)


def test_status_follows_the_events_in_order(db: Session) -> None:
    user_id = add_user(db)
    stored = add_draft(db, user_id, add_resume(db, user_id), add_target(db, user_id))
    decide(db, user_id, stored, "approve")
    assert status(db, user_id, stored.id) == "approved"
    decide(db, user_id, stored, "clear")
    assert status(db, user_id, stored.id) == "draft"
    decide(db, user_id, stored, "reject")
    assert status(db, user_id, stored.id) == "rejected"
    loaded = drafts.get(db, user_id, stored.id)
    assert loaded is not None
    assert [e.decision for e in loaded.events] == ["approve", "clear", "reject"]


def test_count_roots_ignores_edits(db: Session) -> None:
    user_id = add_user(db)
    stored = add_draft(db, user_id, add_resume(db, user_id), add_target(db, user_id))
    child: Draft = replace(stored.draft, id=uuid.uuid4(), parent_id=stored.id)
    drafts.create(db, user_id, child, target_id=stored.target_id, job_id=None)
    assert drafts.count_roots(db, user_id) == 1


def test_target_revision_clears_approved_drafts_on_earlier_versions(db: Session) -> None:
    user_id = add_user(db)
    resume, first = add_resume(db, user_id), add_target(db, user_id)
    approved, rejected, untouched = (add_draft(db, user_id, resume, first) for _ in range(3))
    decide(db, user_id, approved, "approve")
    decide(db, user_id, rejected, "reject")
    second = targets.create(db, user_id, revise_target(first, "Analyst", "ExampleCo", "SQL")).target
    on_second = add_draft(db, user_id, resume, second)
    decide(db, user_id, on_second, "approve")
    lineage = targets.lineage_ids(db, user_id, first.root_id)
    cleared = drafts.reset_for_target(db, user_id, lineage, second.id, drafts.now(db))
    assert cleared == (approved.id,)
    assert [status(db, user_id, d.id) for d in (approved, rejected, untouched, on_second)] == [
        "draft",
        "rejected",
        "draft",
        "approved",
    ]


def test_resume_review_clears_approved_drafts_on_earlier_versions(db: Session) -> None:
    user_id = add_user(db)
    first, target = add_resume(db, user_id), add_target(db, user_id)
    on_first = add_draft(db, user_id, first, target)
    decide(db, user_id, on_first, "approve")
    second = resumes.create_reviewed(
        db, user_id, first, apply_skill_review(first.parsed, ["python"], [], [], True)
    )
    on_second = add_draft(db, user_id, second, target)
    decide(db, user_id, on_second, "approve")
    lineage = resumes.lineage_ids(db, user_id, first.root_id)
    cleared = drafts.reset_for_resume(db, user_id, lineage, second.id, drafts.now(db))
    assert cleared == (on_first.id,)
    assert status(db, user_id, on_first.id) == "draft"
    assert status(db, user_id, on_second.id) == "approved"
    assert resumes.newest_of(db, user_id, [first.id]) == {first.id: second}


def test_queries_are_scoped_to_the_owner(db: Session) -> None:
    owner, other = add_user(db), add_user(db)
    stored = add_draft(db, owner, add_resume(db, owner), add_target(db, owner))
    decide(db, owner, stored, "approve")
    assert drafts.get(db, other, stored.id) is None
    assert drafts.list_for_user(db, other) == []
    assert drafts.count_roots(db, other) == 0
    assert [d.id for d in drafts.list_for_user(db, owner)] == [stored.id]
    assert resumes.lineage_ids(db, other, stored.draft.resume_id) == set()
    assert drafts.reset_for_resume(db, other, {stored.draft.resume_id}, uuid.uuid4(), drafts.now(db)) == ()
    assert status(db, owner, stored.id) == "approved"
