import uuid
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from slate.api.app import create_app
from tests.test_auth import make_settings
from tests.test_jobs_api import ASHA, BEN, GUEST, create_resume


@pytest.fixture(autouse=True)
def clean_users(engine: Engine) -> Iterator[None]:
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from users"))


@pytest.fixture
def client(migrated_url: str) -> TestClient:
    return TestClient(create_app(make_settings(migrated_url)))


def test_milestones_are_the_resumes_gaps(client: TestClient) -> None:
    resume_id = create_resume(client, ASHA)
    r = client.post("/v1/roadmap", json={"resumeId": resume_id, "targetRole": "Analyst"}, headers=ASHA)
    assert r.status_code == 200, r.text
    assert r.headers["cache-control"] == "no-store"
    data = r.json()
    assert data["targetRole"] == "Analyst"
    assert [m["skill"] for m in data["milestones"]] == ["excel", "communication", "statistics", "tableau"]
    assert data["milestones"][0] == {
        "title": "Excel for analysis",
        "why": "excel appears in 2 of 2 Analyst listings but is not on your resume.",
        "resources": [
            {
                "label": "Microsoft Excel help & learning",
                "url": "https://support.microsoft.com/en-us/excel",
            }
        ],
        "etaWeeks": 1,
        "skill": "excel",
    }


def test_same_input_same_output(client: TestClient) -> None:
    resume_id = create_resume(client, ASHA)
    body = {"resumeId": resume_id, "targetRole": "Developer"}
    first = client.post("/v1/roadmap", json=body, headers=ASHA).json()
    assert first["milestones"]
    assert client.post("/v1/roadmap", json=body, headers=ASHA).json() == first


def test_reads_listings_from_the_database(client: TestClient, engine: Engine) -> None:
    resume_id = create_resume(client, ASHA)
    with engine.begin() as connection:
        connection.execute(
            text(
                "insert into jobs (source, source_id, title, company, location, url, skills, observed) "
                "values ('test', 'qa', 'QA Analyst', 'Acme', 'Pune', 'https://example.com/qa', "
                "'{selenium}', 'present')"
            )
        )
    try:
        r = client.post("/v1/roadmap", json={"resumeId": resume_id, "targetRole": "QA"}, headers=ASHA)
    finally:
        with engine.begin() as connection:
            connection.execute(text("delete from jobs where source = 'test'"))
    assert r.status_code == 200, r.text
    assert r.json()["milestones"] == [
        {
            "title": "Learn selenium",
            "why": "selenium appears in 1 of 1 QA listings but is not on your resume.",
            "resources": [],
            "etaWeeks": 2,
            "skill": "selenium",
        }
    ]


@pytest.mark.parametrize("role", ["Astronaut", "", "   "])
def test_unknown_role(client: TestClient, role: str) -> None:
    resume_id = create_resume(client, ASHA)
    r = client.post("/v1/roadmap", json={"resumeId": resume_id, "targetRole": role}, headers=ASHA)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "role_unknown"


def test_guests_need_an_account(client: TestClient) -> None:
    resume_id = create_resume(client, GUEST)
    r = client.post("/v1/roadmap", json={"resumeId": resume_id, "targetRole": "Analyst"}, headers=GUEST)
    assert r.status_code == 403
    assert r.json() == {"error": {"code": "account_required", "message": "Create an account to use this."}}


def test_sign_in_required(client: TestClient) -> None:
    r = client.post("/v1/roadmap", json={"resumeId": str(uuid.uuid4()), "targetRole": "Analyst"})
    assert r.status_code == 401


def test_other_users_resume_gives_404(client: TestClient) -> None:
    mine = create_resume(client, ASHA)
    for resume_id in (mine, str(uuid.uuid4())):
        r = client.post("/v1/roadmap", json={"resumeId": resume_id, "targetRole": "Analyst"}, headers=BEN)
        assert r.status_code == 404
        assert r.headers["cache-control"] == "no-store"
        assert r.json() == {"error": {"code": "not_found", "message": "Resume not found."}}


@pytest.mark.parametrize(
    "body",
    [{"targetRole": "Analyst"}, {"resumeId": "not-a-uuid", "targetRole": "Analyst"}, {"resumeId": None}],
    ids=["missing-resume", "malformed-resume", "missing-role"],
)
def test_invalid_body(client: TestClient, body: dict[str, object]) -> None:
    r = client.post("/v1/roadmap", json=body, headers=ASHA)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_request"


def test_openapi_is_camel_case(client: TestClient) -> None:
    spec = client.get("/openapi.json").json()
    schemas = spec["components"]["schemas"]
    assert set(schemas["RoadmapRequest"]["properties"]) == {"resumeId", "targetRole"}
    assert set(schemas["Roadmap"]["properties"]) == {"targetRole", "milestones"}
    assert set(schemas["Milestone"]["properties"]) == {"title", "why", "resources", "etaWeeks", "skill"}
    assert set(schemas["LearningResource"]["properties"]) == {"label", "url"}
    operation = spec["paths"]["/v1/roadmap"]["post"]
    assert "schema" in operation["responses"]["200"]["content"]["application/json"]
