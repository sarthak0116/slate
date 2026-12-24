import json
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from slate.api.app import create_app
from slate.api.routes.drafts import get_llm
from slate.domain.approvals import EXPORT_LABEL
from slate.domain.claims import HONEST_LIMITS
from slate.domain.drafts import content_sha256
from slate.llm.client import FakeLLM, LLMUnavailable
from tests.domain.test_drafts import CLEAN_REPLY
from tests.queries import counted
from tests.test_auth import bearer, make_settings
from tests.test_jobs_api import ASHA, BEN, GUEST, job_ids

SOURCE = (
    "Asha Verma\n"
    "B.Tech Computer Science, IIITM Gwalior, 2027\n"
    "Intern at ExampleCo (3 months)\n"
    "Skills: Python, Git, Excel\n"
)
TARGET = {"title": "Data Analyst", "organization": "ExampleCo", "rawText": "We want Python and SQL."}
BAD_REPLY: dict[str, object] = {"resume": "Asha Verma [S1]\nSkills: SQL [S4]", "coverNote": ""}


@pytest.fixture(autouse=True)
def clean_users(engine: Engine) -> Iterator[None]:
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from users"))


@pytest.fixture
def app(migrated_url: str) -> FastAPI:
    return create_app(make_settings(migrated_url))


@pytest.fixture
def client(app: FastAPI) -> TestClient:
    return TestClient(app)


def ok(r: Any, status: int = 201) -> dict[str, Any]:
    assert r.status_code == status, r.text
    data: dict[str, Any] = r.json()
    return data


def error(r: Any, status: int, code: str) -> str:
    assert r.status_code == status, r.text
    assert r.headers["cache-control"] == "no-store"
    body = r.json()["error"]
    assert body["code"] == code
    message: str = body["message"]
    return message


def setup(client: TestClient, headers: dict[str, str] = ASHA) -> tuple[str, str]:
    resume = ok(client.post("/v1/resumes", json={"text": SOURCE}, headers=headers))
    target = ok(client.post("/v1/targets", json=TARGET, headers=headers))
    return resume["id"], target["id"]


def new_draft(
    client: TestClient, headers: dict[str, str] = ASHA, mode: str = "template", **context: str
) -> dict[str, Any]:
    if not context:
        resume_id, target_id = setup(client, headers)
        context = {"resumeId": resume_id, "targetId": target_id}
    return ok(client.post("/v1/drafts", json={"mode": mode, **context}, headers=headers))


def decide(client: TestClient, draft_id: str, decision: str, headers: dict[str, str] = ASHA) -> Any:
    return client.post("/v1/approvals", json={"draftId": draft_id, "decision": decision}, headers=headers)


def export(client: TestClient, draft_id: str, headers: dict[str, str] = ASHA) -> Any:
    return client.get(f"/v1/drafts/{draft_id}/export", headers=headers)


def edit(client: TestClient, draft: dict[str, Any], cover_note: str, **change: str) -> Any:
    body = {"tailoredResume": draft["tailoredResume"], "coverNote": cover_note, **change}
    return client.post(f"/v1/drafts/{draft['id']}/edit", json=body, headers=ASHA)


def with_llm(app: FastAPI, *script: dict[str, object] | LLMUnavailable) -> FakeLLM:
    fake = FakeLLM(script)
    app.dependency_overrides[get_llm] = lambda: fake
    return fake


# Creating drafts


def test_template_draft_from_a_target(client: TestClient) -> None:
    resume_id, target_id = setup(client)
    r = client.post(
        "/v1/drafts", json={"resumeId": resume_id, "targetId": target_id, "mode": "template"}, headers=ASHA
    )
    draft = ok(r)
    assert r.headers["cache-control"] == "no-store"
    assert draft == {
        "id": draft["id"],
        "parentId": None,
        "resumeId": resume_id,
        "targetId": target_id,
        "jobId": None,
        "mode": "template",
        "tailoredResume": draft["tailoredResume"],
        "coverNote": draft["coverNote"],
        "contentSha256": content_sha256(draft["tailoredResume"], draft["coverNote"]),
        "aiGenerated": False,
        "status": "draft",
        "claimsChecked": ["excel", "git", "python"],
        "skillGaps": ["sql"],
        "focusSkills": ["python"],
        "forTitle": "Data Analyst",
        "forOrganization": "ExampleCo",
        "violations": [],
        "requiresApproval": True,
        "honestLimits": HONEST_LIMITS,
        "createdAt": draft["createdAt"],
    }
    assert "Relevant skills: python" in draft["tailoredResume"]
    # Target text is context, never evidence: it stays out of the draft.
    assert "We want" not in draft["tailoredResume"] + draft["coverNote"]
    assert client.get(f"/v1/drafts/{draft['id']}", headers=ASHA).json() == draft


def test_source_preserving_draft_keeps_the_resume_byte_exact(client: TestClient) -> None:
    draft = new_draft(client, mode="source_preserving")
    assert draft["tailoredResume"] == SOURCE
    assert (draft["mode"], draft["status"]) == ("source_preserving", "draft")


def test_draft_from_a_job_listing(client: TestClient, engine: Engine) -> None:
    resume_id, _ = setup(client)
    job_id = job_ids(engine)["job_001"]
    draft = new_draft(client, resumeId=resume_id, jobId=job_id)
    assert (draft["jobId"], draft["targetId"]) == (job_id, None)
    assert draft["skillGaps"] == ["sql", "statistics"]


@pytest.mark.parametrize("context", ["both", "neither"])
def test_draft_needs_exactly_one_context(client: TestClient, engine: Engine, context: str) -> None:
    resume_id, target_id = setup(client)
    body: dict[str, str] = {"resumeId": resume_id, "mode": "template"}
    if context == "both":
        body |= {"targetId": target_id, "jobId": job_ids(engine)["job_001"]}
    error(client.post("/v1/drafts", json=body, headers=ASHA), 422, "invalid_request")


def test_draft_from_an_older_resume_version_is_refused(client: TestClient) -> None:
    resume_id, target_id = setup(client)
    review = {"confirm": ["python"], "confirmed": True}
    newer = ok(client.post(f"/v1/resumes/{resume_id}/review", json=review, headers=ASHA))
    body = {"resumeId": resume_id, "targetId": target_id, "mode": "template"}
    message = error(client.post("/v1/drafts", json=body, headers=ASHA), 422, "stale_source")
    assert message == "Use the latest version of this resume or job description."
    assert client.get("/v1/drafts", headers=ASHA).json() == []
    ok(client.post("/v1/drafts", json={**body, "resumeId": newer["id"]}, headers=ASHA))


def test_draft_from_an_older_target_version_is_refused(client: TestClient) -> None:
    resume_id, target_id = setup(client)
    newer = ok(
        client.post(f"/v1/targets/{target_id}/revise", json={**TARGET, "rawText": "SQL."}, headers=ASHA)
    )
    body = {"resumeId": resume_id, "targetId": target_id, "mode": "template"}
    error(client.post("/v1/drafts", json=body, headers=ASHA), 422, "stale_source")
    ok(client.post("/v1/drafts", json={**body, "targetId": newer["id"]}, headers=ASHA))


def test_draft_with_unknown_ids_is_404(client: TestClient) -> None:
    resume_id, target_id = setup(client)
    missing = str(uuid.uuid4())
    for body in (
        {"resumeId": missing, "targetId": target_id},
        {"resumeId": resume_id, "targetId": missing},
        {"resumeId": resume_id, "jobId": missing},
    ):
        error(client.post("/v1/drafts", json={**body, "mode": "template"}, headers=ASHA), 404, "not_found")


def test_unknown_mode_is_rejected(client: TestClient) -> None:
    resume_id, target_id = setup(client)
    body = {"resumeId": resume_id, "targetId": target_id, "mode": "freeform"}
    error(client.post("/v1/drafts", json=body, headers=ASHA), 422, "invalid_request")


def test_template_that_fails_checks_is_not_created(client: TestClient, engine: Engine) -> None:
    resume_id, target_id = setup(client)
    with engine.begin() as connection:
        connection.execute(
            text(
                "update resumes set parsed = jsonb_set(parsed, '{education}', "
                """'[{"degree": "MBA", "institute": "", "year": null}]') where id = :id"""
            ),
            {"id": resume_id},
        )
    body = {"resumeId": resume_id, "targetId": target_id, "mode": "template"}
    error(client.post("/v1/drafts", json=body, headers=ASHA), 422, "checks_failed")
    assert client.get("/v1/drafts", headers=ASHA).json() == []


def test_ai_draft_without_a_key_is_unavailable(client: TestClient) -> None:
    resume_id, target_id = setup(client)
    body = {"resumeId": resume_id, "targetId": target_id, "mode": "ai"}
    error(client.post("/v1/drafts", json=body, headers=ASHA), 422, "ai_unavailable")
    assert client.get("/v1/drafts", headers=ASHA).json() == []


def test_ai_draft_when_the_model_fails_is_unavailable(app: FastAPI, client: TestClient) -> None:
    resume_id, target_id = setup(client)
    with_llm(app, LLMUnavailable("timeout"))
    body = {"resumeId": resume_id, "targetId": target_id, "mode": "ai"}
    error(client.post("/v1/drafts", json=body, headers=ASHA), 422, "ai_unavailable")


def test_ai_draft_with_a_model(app: FastAPI, client: TestClient) -> None:
    fake = with_llm(app, CLEAN_REPLY)
    draft = new_draft(client, mode="ai")
    assert (draft["mode"], draft["aiGenerated"], draft["status"], draft["violations"]) == (
        "ai",
        True,
        "draft",
        [],
    )
    assert draft["tailoredResume"] == CLEAN_REPLY["resume"]
    [prompt] = fake.prompts
    assert "[J] Data Analyst ExampleCo We want Python and SQL." in prompt


def test_ai_draft_with_violations_is_saved_but_cannot_be_approved(app: FastAPI, client: TestClient) -> None:
    with_llm(app, BAD_REPLY)
    draft = new_draft(client, mode="ai")
    assert {v["code"] for v in draft["violations"]} >= {"skill_not_on_resume"}
    error(decide(client, draft["id"], "approve"), 422, "checks_failed")
    assert client.get(f"/v1/drafts/{draft['id']}", headers=ASHA).json()["status"] == "draft"
    error(export(client, draft["id"]), 422, "not_approved")


def test_list_is_newest_first(client: TestClient) -> None:
    first = new_draft(client)
    second = ok(
        client.post(
            "/v1/drafts",
            json={"resumeId": first["resumeId"], "targetId": first["targetId"], "mode": "source_preserving"},
            headers=ASHA,
        )
    )
    r = client.get("/v1/drafts", headers=ASHA)
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    assert r.json() == [second, first]


# Guests


def test_guest_gets_one_draft_preview(client: TestClient) -> None:
    draft = new_draft(client, GUEST)
    body = {"resumeId": draft["resumeId"], "targetId": draft["targetId"], "mode": "template"}
    message = error(client.post("/v1/drafts", json=body, headers=GUEST), 403, "guest_limit")
    assert message == "Create an account to keep more than one draft."
    # The limit is per guest.
    new_draft(client, bearer("dev-guest:2"))


def test_guest_cannot_approve_or_export(client: TestClient) -> None:
    draft = new_draft(client, GUEST)
    error(decide(client, draft["id"], "approve", GUEST), 403, "account_required")
    error(decide(client, draft["id"], "reject", GUEST), 403, "account_required")
    error(export(client, draft["id"], GUEST), 403, "account_required")


# Approving and exporting


def test_approve_then_export_the_exact_version(client: TestClient) -> None:
    draft = new_draft(client)
    r = decide(client, draft["id"], "approve")
    approved = ok(r, 200)
    assert r.headers["cache-control"] == "no-store"
    assert approved == {**draft, "status": "approved"}
    r = export(client, draft["id"])
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "text/plain; charset=utf-8"
    assert r.headers["content-disposition"] == f'attachment; filename="slate-draft-{draft["id"]}.txt"'
    assert r.headers["cache-control"] == "no-store"
    assert r.text.startswith(f"{EXPORT_LABEL}\nDraft id: {draft['id']}\n")
    assert f"RESUME DRAFT\n{draft['tailoredResume']}\n" in r.text
    assert "PASTED TARGET CONTEXT" in r.text


PASTED_HEADING = "PASTED TARGET CONTEXT (user-pasted, not verified, not applicant evidence)"
LISTING_HEADING = "JOB LISTING CONTEXT (sample listing, not applicant evidence)"


@pytest.mark.parametrize("context", ["target", "job"])
def test_export_heading_names_the_kind_of_context(client: TestClient, engine: Engine, context: str) -> None:
    resume_id, target_id = setup(client)
    if context == "target":
        draft = new_draft(client, resumeId=resume_id, targetId=target_id)
        heading, other = PASTED_HEADING, LISTING_HEADING
    else:
        draft = new_draft(client, resumeId=resume_id, jobId=job_ids(engine)["job_001"])
        heading, other = LISTING_HEADING, PASTED_HEADING
    ok(decide(client, draft["id"], "approve"), 200)
    r = export(client, draft["id"])
    assert r.status_code == 200, r.text
    lines = r.text.splitlines()
    assert heading in lines
    assert other not in lines


def test_reject_is_terminal(client: TestClient) -> None:
    draft = new_draft(client)
    assert ok(decide(client, draft["id"], "reject"), 200)["status"] == "rejected"
    error(decide(client, draft["id"], "approve"), 422, "draft_rejected")
    error(decide(client, draft["id"], "reject"), 422, "draft_rejected")
    error(export(client, draft["id"]), 422, "not_approved")


def test_invalid_decision_is_rejected(client: TestClient) -> None:
    draft = new_draft(client)
    error(decide(client, draft["id"], "clear"), 422, "invalid_request")


def test_export_of_a_never_approved_draft_fails(client: TestClient) -> None:
    draft = new_draft(client)
    error(export(client, draft["id"]), 422, "not_approved")


def test_tampered_content_is_not_approved(client: TestClient, engine: Engine) -> None:
    draft = new_draft(client)
    ok(decide(client, draft["id"], "approve"), 200)
    with engine.begin() as connection:
        connection.execute(
            text("update drafts set cover_note = 'I know SQL.' where id = :id"), {"id": draft["id"]}
        )
    assert client.get(f"/v1/drafts/{draft['id']}", headers=ASHA).json()["status"] == "draft"
    error(export(client, draft["id"]), 422, "not_approved")
    error(decide(client, draft["id"], "approve"), 422, "checks_failed")


def test_changed_job_listing_blocks_approval(client: TestClient, engine: Engine) -> None:
    resume_id, _ = setup(client)
    job_id = job_ids(engine)["job_001"]
    draft = new_draft(client, resumeId=resume_id, jobId=job_id)
    with engine.begin() as connection:
        connection.execute(text("update jobs set skills = skills || '{java}' where id = :id"), {"id": job_id})
    try:
        error(decide(client, draft["id"], "approve"), 422, "checks_failed")
    finally:
        with engine.begin() as connection:
            connection.execute(
                text("update jobs set skills = array_remove(skills, 'java') where id = :id"), {"id": job_id}
            )
    ok(decide(client, draft["id"], "approve"), 200)


# Editing


def test_edit_creates_a_new_draft(client: TestClient) -> None:
    parent = new_draft(client)
    child = ok(edit(client, parent, "Hello, I am applying for this role."))
    assert child["id"] != parent["id"]
    assert (child["parentId"], child["status"], child["coverNote"]) == (
        parent["id"],
        "draft",
        "Hello, I am applying for this role.",
    )
    assert child["contentSha256"] == content_sha256(child["tailoredResume"], child["coverNote"])
    assert client.get(f"/v1/drafts/{parent['id']}", headers=ASHA).json() == parent


def test_edit_invalidates_the_parents_approval(client: TestClient) -> None:
    parent = new_draft(client)
    ok(decide(client, parent["id"], "approve"), 200)
    assert export(client, parent["id"]).status_code == 200
    child = ok(edit(client, parent, "Hello, I am applying."))
    assert child["status"] == "draft"
    assert client.get(f"/v1/drafts/{parent['id']}", headers=ASHA).json()["status"] == "draft"
    error(export(client, parent["id"]), 422, "not_approved")
    error(export(client, child["id"]), 422, "not_approved")


def test_edit_that_fails_checks_is_not_created(client: TestClient) -> None:
    parent = new_draft(client)
    error(edit(client, parent, "I have 5 years of SQL."), 422, "checks_failed")
    assert len(client.get("/v1/drafts", headers=ASHA).json()) == 1


def test_edit_cannot_change_the_preserved_block(client: TestClient) -> None:
    parent = new_draft(client, mode="source_preserving")
    changed = parent["tailoredResume"].replace("3 months", "6 months")
    error(edit(client, parent, parent["coverNote"], tailoredResume=changed), 422, "preserved_block_changed")
    # Text after the preserved block is allowed and checked.
    ok(edit(client, parent, parent["coverNote"], tailoredResume=parent["tailoredResume"] + "\nGit user."))


def test_ai_edit_is_saved_with_its_violations(app: FastAPI, client: TestClient) -> None:
    with_llm(app, CLEAN_REPLY)
    parent = new_draft(client, mode="ai")
    child = ok(edit(client, parent, "I know SQL [S4]"))
    assert child["violations"]
    error(decide(client, child["id"], "approve"), 422, "checks_failed")


# Resets from new source versions


def test_target_revision_resets_approval(client: TestClient) -> None:
    draft = new_draft(client)
    ok(decide(client, draft["id"], "approve"), 200)
    assert export(client, draft["id"]).status_code == 200
    ok(
        client.post(
            f"/v1/targets/{draft['targetId']}/revise", json={**TARGET, "rawText": "SQL."}, headers=ASHA
        )
    )
    assert client.get(f"/v1/drafts/{draft['id']}", headers=ASHA).json()["status"] == "draft"
    error(export(client, draft["id"]), 422, "not_approved")
    # The draft is bound to the superseded target version, so it cannot be approved again.
    error(decide(client, draft["id"], "approve"), 422, "checks_failed")


def test_resume_review_resets_approval(client: TestClient) -> None:
    draft = new_draft(client)
    ok(decide(client, draft["id"], "approve"), 200)
    assert export(client, draft["id"]).status_code == 200
    review = {"confirm": ["python"], "confirmed": True}
    ok(client.post(f"/v1/resumes/{draft['resumeId']}/review", json=review, headers=ASHA))
    assert client.get(f"/v1/drafts/{draft['id']}", headers=ASHA).json()["status"] == "draft"
    error(export(client, draft["id"]), 422, "not_approved")
    error(decide(client, draft["id"], "approve"), 422, "checks_failed")


# Isolation


def test_other_users_get_404_on_every_route(client: TestClient) -> None:
    draft = new_draft(client)
    ben_resume, ben_target = setup(client, BEN)
    draft_id = draft["id"]
    error(client.get(f"/v1/drafts/{draft_id}", headers=BEN), 404, "not_found")
    error(edit_as(client, draft, BEN), 404, "not_found")
    error(decide(client, draft_id, "approve", BEN), 404, "not_found")
    error(decide(client, draft_id, "reject", BEN), 404, "not_found")
    error(export(client, draft_id, BEN), 404, "not_found")
    for body in (
        {"resumeId": draft["resumeId"], "targetId": ben_target},
        {"resumeId": ben_resume, "targetId": draft["targetId"]},
    ):
        error(client.post("/v1/drafts", json={**body, "mode": "template"}, headers=BEN), 404, "not_found")
    assert client.get("/v1/drafts", headers=BEN).json() == []
    # Nothing Ben did touched Asha's draft.
    assert client.get(f"/v1/drafts/{draft_id}", headers=ASHA).json() == draft


def edit_as(client: TestClient, draft: dict[str, Any], headers: dict[str, str]) -> Any:
    body = {"tailoredResume": draft["tailoredResume"], "coverNote": draft["coverNote"]}
    return client.post(f"/v1/drafts/{draft['id']}/edit", json=body, headers=headers)


def test_requires_sign_in(client: TestClient) -> None:
    some_id = uuid.uuid4()
    assert client.get("/v1/drafts").status_code == 401
    assert client.get(f"/v1/drafts/{some_id}").status_code == 401
    assert client.get(f"/v1/drafts/{some_id}/export").status_code == 401
    assert (
        client.post("/v1/approvals", json={"draftId": str(some_id), "decision": "approve"}).status_code == 401
    )


def test_openapi_uses_camel_case(client: TestClient) -> None:
    schemas = client.get("/openapi.json").json()["components"]["schemas"]
    assert set(schemas["Draft"]["properties"]) == {
        "id",
        "parentId",
        "resumeId",
        "targetId",
        "jobId",
        "mode",
        "tailoredResume",
        "coverNote",
        "contentSha256",
        "aiGenerated",
        "status",
        "claimsChecked",
        "skillGaps",
        "focusSkills",
        "forTitle",
        "forOrganization",
        "violations",
        "requiresApproval",
        "honestLimits",
        "createdAt",
    }
    assert set(schemas["CreateDraft"]["properties"]) == {"resumeId", "targetId", "jobId", "mode"}
    assert set(schemas["EditDraft"]["properties"]) == {"tailoredResume", "coverNote"}
    assert set(schemas["Rewording"]["properties"]) == {"line", "suggestion", "newWords"}
    assert set(schemas["ApprovalRequest"]["properties"]) == {"draftId", "decision"}
    assert schemas["ApprovalRequest"]["properties"]["decision"]["enum"] == ["approve", "reject"]
    assert {"rawText", "rawSha256", "sourceUrl", "rootId"} <= set(schemas["Target"]["properties"])
    assert "rawText" not in schemas["TargetListEntry"]["properties"]


# Rearranged drafts and rewording


def test_rearranged_draft_keeps_the_resumes_lines_with_the_jobs_skills_first(client: TestClient) -> None:
    draft = new_draft(client, mode="rearranged")
    assert (draft["mode"], draft["status"], draft["violations"]) == ("rearranged", "draft", [])
    assert draft["focusSkills"] == ["python"]
    assert draft["tailoredResume"].splitlines() == [
        "Asha Verma",
        "B.Tech Computer Science, IIITM Gwalior, 2027",
        "Intern at ExampleCo (3 months)",
        "",
        "Skills: Python, Git, Excel",
    ]
    assert "Python" in draft["coverNote"]


def test_rearranged_draft_can_be_approved_and_exported(client: TestClient) -> None:
    draft = new_draft(client, mode="rearranged")
    ok(decide(client, draft["id"], "approve"), 200)
    assert export(client, draft["id"]).status_code == 200


def reword(client: TestClient, draft_id: str, line: str, headers: dict[str, str] = ASHA) -> Any:
    return client.post(f"/v1/drafts/{draft_id}/reword", json={"line": line}, headers=headers)


def test_reword_suggests_new_wording_and_changes_nothing(app: FastAPI, client: TestClient) -> None:
    draft = new_draft(client, mode="rearranged")
    fake = with_llm(app, {"line": "Interned at ExampleCo for 3 months"})
    found = ok(reword(client, draft["id"], "Intern at ExampleCo (3 months)"), 200)
    assert found == {
        "line": "Intern at ExampleCo (3 months)",
        "suggestion": "Interned at ExampleCo for 3 months",
        "newWords": [],
    }
    assert len(fake.prompts) == 1
    # A suggestion is not an edit: the draft is unchanged until the person accepts it.
    assert client.get(f"/v1/drafts/{draft['id']}", headers=ASHA).json() == draft


def test_reword_of_a_line_not_in_the_draft_makes_no_model_call(app: FastAPI, client: TestClient) -> None:
    draft = new_draft(client, mode="rearranged")
    fake = with_llm(app)
    error(reword(client, draft["id"], "Led a team of 40"), 422, "line_not_in_draft")
    assert fake.prompts == []


def test_reword_that_adds_a_fact_is_refused(app: FastAPI, client: TestClient) -> None:
    draft = new_draft(client, mode="rearranged")
    with_llm(app, {"line": "Intern at ExampleCo for 12 months"})
    error(reword(client, draft["id"], "Intern at ExampleCo (3 months)"), 422, "rewording_unsafe")


def test_reword_without_a_model_is_unavailable(client: TestClient) -> None:
    draft = new_draft(client, mode="rearranged")
    error(reword(client, draft["id"], "Asha Verma"), 422, "ai_unavailable")


def test_reword_counts_against_the_daily_limit(app: FastAPI, client: TestClient) -> None:
    draft = new_draft(client, GUEST, mode="rearranged")
    with_llm(app, *[{"line": "Asha Verma"}] * 4)
    for _ in range(3):
        ok(reword(client, draft["id"], "Asha Verma", GUEST), 200)
    error(reword(client, draft["id"], "Asha Verma", GUEST), 429, "rewording_limit")


def test_reword_of_another_users_draft_is_404(app: FastAPI, client: TestClient) -> None:
    draft = new_draft(client, mode="rearranged")
    with_llm(app, {"line": "Asha Verma"})
    error(reword(client, draft["id"], "Asha Verma", BEN), 404, "not_found")


def test_more_drafts_take_no_more_queries(client: TestClient, engine: Engine) -> None:
    resume_id = new_draft(client)["resumeId"]
    job = list(job_ids(engine).values())
    ok(
        client.post(
            "/v1/drafts", json={"resumeId": resume_id, "jobId": job[0], "mode": "template"}, headers=ASHA
        )
    )
    with counted() as few:
        assert client.get("/v1/drafts", headers=ASHA).is_success
    new_draft(client)
    ok(
        client.post(
            "/v1/drafts", json={"resumeId": resume_id, "jobId": job[1], "mode": "template"}, headers=ASHA
        )
    )
    with counted() as many:
        listed = client.get("/v1/drafts", headers=ASHA).json()
    assert len(listed) == 4 and len(many) == len(few)


def test_an_edit_the_database_cannot_hold_is_refused(client: TestClient) -> None:
    draft = new_draft(client)
    headers = ASHA | {"Content-Type": "application/json"}
    for bad in ("\x00", "\ud83d"):
        body = json.dumps({"tailoredResume": draft["tailoredResume"], "coverNote": f"Hello {bad}"})
        r = client.post(f"/v1/drafts/{draft['id']}/edit", content=body, headers=headers)
        error(r, 422, "draft_unreadable")
