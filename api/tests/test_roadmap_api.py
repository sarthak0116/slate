import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from slate.api.app import create_app
from tests.queries import counted
from tests.test_auth import make_settings
from tests.test_jobs_api import ASHA, BEN, GUEST, create_resume, job_ids
from tests.test_targets_api import BODY, create_target


@pytest.fixture(autouse=True)
def clean_users(engine: Engine) -> Iterator[None]:
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from users"))


@pytest.fixture
def client(migrated_url: str) -> TestClient:
    return TestClient(create_app(make_settings(migrated_url)))


def roadmap(client: TestClient, headers: dict[str, str], **body: object) -> Any:
    return client.post("/v1/roadmap", json=body, headers=headers)


def test_milestones_are_the_gaps_across_the_given_roles(client: TestClient, engine: Engine) -> None:
    resume_id = create_resume(client, ASHA)
    ids = job_ids(engine)
    r = roadmap(client, ASHA, resumeId=resume_id, jobIds=[ids["job_001"], ids["job_005"]])
    assert r.status_code == 200, r.text
    assert r.headers["cache-control"] == "no-store"
    data = r.json()
    assert [m["skill"] for m in data["milestones"]] == ["excel", "communication", "statistics", "tableau"]
    assert data["milestones"][0] == {
        "title": "Excel for analysis",
        "why": "excel appears in 2 of 2 roles in view but is not on your resume.",
        "resources": [
            {"label": "Microsoft Excel help & learning", "url": "https://support.microsoft.com/en-us/excel"}
        ],
        "etaWeeks": 1,
        "skill": "excel",
        "demand": "2 of 2",
    }


def test_pasted_targets_count_and_can_be_the_focus(client: TestClient, engine: Engine) -> None:
    resume_id = create_resume(client, ASHA)
    target = create_target(client, ASHA, BODY | {"rawText": "Need Tableau and SQL."})
    ids = job_ids(engine)
    r = roadmap(
        client,
        ASHA,
        resumeId=resume_id,
        jobIds=[ids["job_005"]],
        targetIds=[target["id"]],
        focusTargetId=target["id"],
    )
    assert r.status_code == 200, r.text
    assert [(m["skill"], m["demand"]) for m in r.json()["milestones"]] == [("tableau", "2 of 2")]


def test_pasted_target_with_no_skills_is_fine(client: TestClient) -> None:
    resume_id = create_resume(client, ASHA)
    target = create_target(client, ASHA, BODY | {"rawText": "A friendly team."})
    r = roadmap(client, ASHA, resumeId=resume_id, targetIds=[target["id"]])
    assert r.status_code == 200 and r.json()["milestones"] == []


def test_same_input_same_output(client: TestClient, engine: Engine) -> None:
    resume_id = create_resume(client, ASHA)
    body = {"resumeId": resume_id, "jobIds": list(job_ids(engine).values())}
    first = client.post("/v1/roadmap", json=body, headers=ASHA).json()
    assert first["milestones"]
    assert client.post("/v1/roadmap", json=body, headers=ASHA).json() == first


def test_guest_can_get_a_roadmap(client: TestClient, engine: Engine) -> None:
    resume_id = create_resume(client, GUEST)
    r = roadmap(client, GUEST, resumeId=resume_id, jobIds=[job_ids(engine)["job_001"]])
    assert r.status_code == 200, r.text


def test_sign_in_required(client: TestClient) -> None:
    r = client.post("/v1/roadmap", json={"resumeId": str(uuid.uuid4()), "jobIds": [str(uuid.uuid4())]})
    assert r.status_code == 401


def test_other_users_resume_gives_404(client: TestClient, engine: Engine) -> None:
    mine = create_resume(client, ASHA)
    job = job_ids(engine)["job_001"]
    for resume_id in (mine, str(uuid.uuid4())):
        r = roadmap(client, BEN, resumeId=resume_id, jobIds=[job])
        assert r.status_code == 404
        assert r.json() == {"error": {"code": "not_found", "message": "Resume not found."}}


def test_unknown_job_id_is_404(client: TestClient) -> None:
    resume_id = create_resume(client, ASHA)
    r = roadmap(client, ASHA, resumeId=resume_id, jobIds=[str(uuid.uuid4())])
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"


def test_foreign_target_id_is_404(client: TestClient) -> None:
    target = create_target(client, BEN)
    resume_id = create_resume(client, ASHA)
    r = roadmap(client, ASHA, resumeId=resume_id, targetIds=[target["id"]])
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"


@pytest.mark.parametrize(
    "body",
    [
        {"jobIds": []},
        {"resumeId": "not-a-uuid", "jobIds": ["00000000-0000-0000-0000-000000000001"]},
        {"resumeId": "00000000-0000-0000-0000-000000000001"},
        {"resumeId": "00000000-0000-0000-0000-000000000001", "jobIds": [], "targetIds": []},
        {
            "resumeId": "00000000-0000-0000-0000-000000000001",
            "jobIds": [str(uuid.uuid4()) for _ in range(501)],
        },
        {
            "resumeId": "00000000-0000-0000-0000-000000000001",
            "targetIds": [str(uuid.uuid4()) for _ in range(51)],
        },
        {
            "resumeId": "00000000-0000-0000-0000-000000000001",
            "jobIds": ["00000000-0000-0000-0000-000000000002"],
            "focusJobId": "00000000-0000-0000-0000-000000000003",
        },
        {
            "resumeId": "00000000-0000-0000-0000-000000000001",
            "jobIds": ["00000000-0000-0000-0000-000000000002"],
            "targetIds": ["00000000-0000-0000-0000-000000000003"],
            "focusJobId": "00000000-0000-0000-0000-000000000002",
            "focusTargetId": "00000000-0000-0000-0000-000000000003",
        },
    ],
    ids=[
        "missing-resume",
        "malformed-resume",
        "no-ids",
        "empty-ids",
        "too-many-jobs",
        "too-many-targets",
        "focus-not-in-ids",
        "two-focuses",
    ],
)
def test_invalid_body(client: TestClient, body: dict[str, object]) -> None:
    r = client.post("/v1/roadmap", json=body, headers=ASHA)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_request"


def test_openapi_is_camel_case(client: TestClient) -> None:
    spec = client.get("/openapi.json").json()
    schemas = spec["components"]["schemas"]
    assert set(schemas["RoadmapRequest"]["properties"]) == {
        "resumeId",
        "jobIds",
        "targetIds",
        "focusJobId",
        "focusTargetId",
    }
    assert set(schemas["Milestone"]["properties"]) == {
        "title",
        "why",
        "resources",
        "etaWeeks",
        "skill",
        "demand",
    }
    assert set(schemas["Roadmap"]["properties"]) == {"milestones"}


def test_more_roles_take_no_more_queries(client: TestClient, engine: Engine) -> None:
    resume_id = create_resume(client, ASHA)
    jobs = list(job_ids(engine).values())
    pasted = [create_target(client, ASHA)["id"] for _ in range(3)]
    with counted() as few:
        assert roadmap(client, ASHA, resumeId=resume_id, jobIds=jobs[:1], targetIds=pasted[:1]).is_success
    with counted() as many:
        assert roadmap(client, ASHA, resumeId=resume_id, jobIds=jobs, targetIds=pasted).is_success
    assert len(jobs) > 1 and len(many) == len(few)
