import hashlib
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from slate.api.app import create_app
from slate.api.auth import get_resume_llm
from slate.api.routes.targets import get_link_reader
from slate.links.types import LinkError, ReadPosting
from slate.llm.client import FakeLLM
from tests.queries import counted
from tests.test_auth import make_settings
from tests.test_jobs_api import ASHA, BEN, GUEST, create_resume

RAW = "We want Python and SQL.\r\n  Exactly as pasted.  "
BODY = {
    "title": "Data Analyst",
    "organization": "ExampleCo",
    "rawText": RAW,
    "sourceUrl": "https://ex.com/jd",
}


@pytest.fixture(autouse=True)
def clean_users(engine: Engine) -> Iterator[None]:
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from users"))


@pytest.fixture
def client(migrated_url: str) -> TestClient:
    return TestClient(create_app(make_settings(migrated_url)))


def create_target(client: TestClient, headers: dict[str, str], body: dict[str, Any] = BODY) -> dict[str, Any]:
    r = client.post("/v1/targets", json=body, headers=headers)
    assert r.status_code == 201, r.text
    data: dict[str, Any] = r.json()
    return data


def test_create_stores_the_exact_text(client: TestClient) -> None:
    r = client.post("/v1/targets", json=BODY, headers=ASHA)
    assert r.status_code == 201, r.text
    assert r.headers["cache-control"] == "no-store"
    data = r.json()
    assert data == {
        "id": data["id"],
        "parentId": None,
        "rootId": data["id"],
        "version": 1,
        "title": "Data Analyst",
        "organization": "ExampleCo",
        "rawText": RAW,
        "rawSha256": hashlib.sha256(RAW.encode()).hexdigest(),
        "sourceUrl": "https://ex.com/jd",
        "label": "user_pasted_not_verified",
        "createdAt": data["createdAt"],
        # RAW has no headings, so every line naming a catalog skill is a minimum requirement.
        "requirements": {
            "items": [
                {
                    "kind": "minimum",
                    "text": "We want Python and SQL.",
                    "quote": "We want Python and SQL.",
                    "skills": ["python", "sql"],
                }
            ],
            "yearsMin": None,
            "degree": None,
            "by": "rules",
        },
    }
    assert client.get(f"/v1/targets/{data['id']}", headers=ASHA).json() == data


def test_guests_can_create_targets(client: TestClient) -> None:
    create_target(client, GUEST)


@pytest.mark.parametrize(
    ("change", "code"),
    [
        ({"rawText": "   "}, "invalid_raw_text"),
        ({"title": ""}, "invalid_title"),
        ({"organization": "a\nb"}, "invalid_organization"),
        ({"sourceUrl": "javascript:alert(1)"}, "invalid_source_url"),
    ],
)
def test_create_rejects_invalid_fields(client: TestClient, change: dict[str, str], code: str) -> None:
    r = client.post("/v1/targets", json={**BODY, **change}, headers=ASHA)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == code


def test_list_is_newest_first_without_raw_text(client: TestClient) -> None:
    first = create_target(client, ASHA)
    second = create_target(client, ASHA, {**BODY, "title": "Analyst", "sourceUrl": None})
    r = client.get("/v1/targets", headers=ASHA)
    assert r.status_code == 200
    items = r.json()
    assert [i["id"] for i in items] == [second["id"], first["id"]]
    assert "rawText" not in items[0]
    no_match = {
        "matchScore": None,
        "fitRank": None,
        "matchedSkills": None,
        "missingSkills": None,
        "reason": None,
    }
    assert items[0] == {k: v for k, v in second.items() if k not in ("rawText", "requirements")} | no_match


def test_revise_creates_the_next_version(client: TestClient) -> None:
    first = create_target(client, ASHA)
    r = client.post(
        f"/v1/targets/{first['id']}/revise", json={**BODY, "rawText": "Now SQL only."}, headers=ASHA
    )
    assert r.status_code == 201, r.text
    second = r.json()
    assert (second["parentId"], second["rootId"], second["version"]) == (first["id"], first["id"], 2)
    assert second["rawText"] == "Now SQL only."
    assert client.get(f"/v1/targets/{first['id']}", headers=ASHA).json() == first


def test_other_users_get_404(client: TestClient) -> None:
    target = create_target(client, ASHA)
    assert client.get(f"/v1/targets/{target['id']}", headers=BEN).status_code == 404
    r = client.post(f"/v1/targets/{target['id']}/revise", json=BODY, headers=BEN)
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"
    assert client.get("/v1/targets", headers=BEN).json() == []
    assert client.get(f"/v1/targets/{uuid.uuid4()}", headers=ASHA).status_code == 404


def test_requires_sign_in(client: TestClient) -> None:
    assert client.get("/v1/targets").status_code == 401
    assert client.post("/v1/targets", json=BODY).status_code == 401


def listed(client: TestClient, headers: dict[str, str], **params: str) -> list[dict[str, Any]]:
    r = client.get("/v1/targets", params=params, headers=headers)
    assert r.status_code == 200, r.text
    items: list[dict[str, Any]] = r.json()
    return items


def test_targets_with_resume_carry_match(client: TestClient) -> None:
    resume_id = create_resume(client, ASHA)
    create_target(client, ASHA, BODY | {"rawText": "Need Python and SQL and Docker."})
    (item,) = listed(client, ASHA, resumeId=resume_id)
    assert item["matchedSkills"] == ["python", "sql"] and item["missingSkills"] == ["docker"]
    assert item["matchScore"] == 0.67 and item["reason"].startswith("Matches 2 of 3")
    assert item["fitRank"] > 0


def test_target_naming_no_skills_scores_zero_with_reason(client: TestClient) -> None:
    resume_id = create_resume(client, ASHA)
    create_target(client, ASHA, BODY | {"rawText": "A friendly team. Apply soon."})
    (item,) = listed(client, ASHA, resumeId=resume_id)
    assert item["matchScore"] == 0.0 and "names no required skills" in item["reason"]


def test_only_latest_version_carries_match(client: TestClient) -> None:
    resume_id = create_resume(client, ASHA)
    first = create_target(client, ASHA)
    r = client.post(f"/v1/targets/{first['id']}/revise", json=BODY | {"rawText": "Need SQL."}, headers=ASHA)
    assert r.status_code == 201, r.text
    latest, older = listed(client, ASHA, resumeId=resume_id)
    assert latest["version"] == 2 and latest["matchScore"] == 1.0
    assert older["version"] == 1 and older["matchScore"] is None


def test_targets_without_resume_match_null(client: TestClient) -> None:
    create_target(client, ASHA)
    (item,) = listed(client, ASHA)
    assert item["matchScore"] is None and item["matchedSkills"] is None and item["reason"] is None


def test_targets_other_users_resume_404(client: TestClient) -> None:
    resume_id = create_resume(client, BEN)
    r = client.get("/v1/targets", params={"resumeId": resume_id}, headers=ASHA)
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"


# Links


POSTING = ReadPosting(
    title="Software Development Engineer",
    company="Amazon",
    location="Hyderabad, Telangana, IND",
    url="https://www.amazon.jobs/en/jobs/1/sde",
    text=(
        "Basic qualifications\n- 1+ years of professional experience\n- Python\n"
        "Preferred qualifications\n- AWS\n"
    ),
    site="amazon.jobs",
)


def link_client(migrated_url: str, reader: Any, llm: Any = None) -> TestClient:
    app = create_app(make_settings(migrated_url))
    app.dependency_overrides[get_link_reader] = lambda: reader
    app.dependency_overrides[get_resume_llm] = lambda: llm
    return TestClient(app)


def from_link(client: TestClient, headers: dict[str, str] = ASHA, url: str = POSTING.url) -> Any:
    return client.post("/v1/targets/from-link", json={"url": url}, headers=headers)


def test_from_link_creates_target_with_rules_requirements(migrated_url: str) -> None:
    client = link_client(migrated_url, lambda url: POSTING)
    r = from_link(client)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["label"] == "fetched_from_link" and body["sourceUrl"] == POSTING.url
    assert (body["title"], body["organization"]) == ("Software Development Engineer", "Amazon")
    assert body["rawText"] == POSTING.text
    req = body["requirements"]
    assert req["by"] == "rules" and req["yearsMin"] == 1
    assert [(i["kind"], i["skills"]) for i in req["items"]] == [
        ("minimum", []),
        ("minimum", ["python"]),
        ("preferred", ["aws"]),
    ]


def test_from_link_uses_the_model_when_allowed(migrated_url: str) -> None:
    llm = FakeLLM(
        [
            {
                "minimum": [{"text": "Python", "quote": "Python"}],
                "preferred": [],
                "yearsMin": None,
                "degree": None,
            }
        ]
    )
    r = from_link(link_client(migrated_url, lambda url: POSTING, llm))
    assert r.status_code == 201, r.text
    assert r.json()["requirements"]["by"] == "model" and len(llm.prompts) == 1


def test_from_link_over_llm_limit_falls_back_to_rules(migrated_url: str, engine: Engine) -> None:
    client = link_client(migrated_url, lambda url: POSTING, FakeLLM([]))
    for _ in range(3):
        assert from_link(client, GUEST).status_code == 201
    r = from_link(client, GUEST)
    assert r.status_code == 201 and r.json()["requirements"]["by"] == "rules"


def test_from_link_blocked_site_is_400(migrated_url: str) -> None:
    def reader(url: str) -> ReadPosting:
        raise LinkError.not_allowed("This site doesn't allow other apps to read its pages.")

    r = from_link(link_client(migrated_url, reader))
    assert r.status_code == 400 and r.json()["error"]["code"] == "link_not_allowed"


def test_from_link_unreadable_is_422(migrated_url: str) -> None:
    def reader(url: str) -> ReadPosting:
        raise LinkError.unreadable()

    r = from_link(link_client(migrated_url, reader))
    assert r.status_code == 422 and r.json()["error"]["code"] == "link_unreadable"


def test_from_link_11th_in_an_hour_is_429(migrated_url: str) -> None:
    def reader(url: str) -> ReadPosting:
        raise LinkError.unreadable()

    client = link_client(migrated_url, reader)
    for _ in range(10):
        assert from_link(client).status_code == 422
    r = from_link(client)
    assert r.status_code == 429 and r.json()["error"]["code"] == "link_rate_limited"


def test_from_link_body_is_validated(migrated_url: str) -> None:
    client = link_client(migrated_url, lambda url: POSTING)
    for body in ({}, {"url": ""}, {"url": "x" * 2100}):
        r = client.post("/v1/targets/from-link", json=body, headers=ASHA)
        assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_request"


def test_pasted_target_gets_rules_requirements(client: TestClient) -> None:
    body = create_target(client, ASHA, BODY | {"rawText": "Minimum qualifications:\nPython\nSQL\n"})
    assert body["label"] == "user_pasted_not_verified"
    assert [i["skills"] for i in body["requirements"]["items"]] == [["python"], ["sql"]]


def test_revise_recomputes_requirements(client: TestClient) -> None:
    first = create_target(client, ASHA, BODY | {"rawText": "Minimum qualifications:\nPython\n"})
    r = client.post(
        f"/v1/targets/{first['id']}/revise",
        json=BODY | {"rawText": "Minimum qualifications:\nTableau\n"},
        headers=ASHA,
    )
    assert r.status_code == 201 and r.json()["requirements"]["items"][0]["skills"] == ["tableau"]


# Fit check

CHECK_RESUME = (
    "Asha Verma\nSkills: Python, SQL, AWS\nExperience\nSoftware Intern, Acme (8 months)\n"
    "- Built REST APIs in Python\nEducation\nB.Tech CSE, IIITM Gwalior, 2027\n"
)


def resume_from(client: TestClient, headers: dict[str, str], text: str) -> str:
    r = client.post("/v1/resumes", json={"text": text}, headers=headers)
    assert r.status_code == 201, r.text
    resume_id: str = r.json()["id"]
    return resume_id


def test_check_returns_verdict_marks_fixes_and_note(client: TestClient) -> None:
    resume_id = resume_from(client, ASHA, CHECK_RESUME)
    posting = "Basic Qualifications\n- Python\n- AWS\n- Docker\nPreferred Qualifications\n- SQL\n"
    target = create_target(client, ASHA, BODY | {"rawText": posting})
    r = client.get(f"/v1/targets/{target['id']}/check", params={"resumeId": resume_id}, headers=ASHA)
    assert r.status_code == 200, r.text
    assert r.headers["cache-control"] == "no-store"
    fit = r.json()
    assert fit["verdict"] == "stretch"
    assert (fit["minimumMet"], fit["minimumTotal"], fit["preferredMet"], fit["preferredTotal"]) == (
        2,
        3,
        1,
        1,
    )
    assert fit["holdingBack"].startswith('"Docker"')
    assert [(i["text"], i["mark"]) for i in fit["requirements"]] == [
        ("Python", "met"),
        ("AWS", "unproven"),
        ("Docker", "missing"),
        ("SQL", "unproven"),
    ]
    assert fit["requirements"][0]["resumeEvidence"] == "- Built REST APIs in Python"
    assert fit["fixes"][0]["kind"] == "resume_fix"
    assert fit["note"].startswith("This is a fit check")


def test_check_needs_owned_target_and_resume(client: TestClient) -> None:
    mine = resume_from(client, ASHA, CHECK_RESUME)
    theirs_target = create_target(client, BEN)
    r = client.get(f"/v1/targets/{theirs_target['id']}/check", params={"resumeId": mine}, headers=ASHA)
    assert r.status_code == 404 and r.json()["error"]["message"] == "Target not found."
    my_target = create_target(client, ASHA)
    theirs_resume = resume_from(client, BEN, CHECK_RESUME)
    r = client.get(f"/v1/targets/{my_target['id']}/check", params={"resumeId": theirs_resume}, headers=ASHA)
    assert r.status_code == 404 and r.json()["error"]["message"] == "Resume not found."


def test_check_needs_a_resume_id(client: TestClient) -> None:
    target = create_target(client, ASHA)
    r = client.get(f"/v1/targets/{target['id']}/check", headers=ASHA)
    assert r.status_code == 422


def test_check_target_without_requirements_uses_rules(client: TestClient, engine: Engine) -> None:
    resume_id = resume_from(client, ASHA, CHECK_RESUME)
    target = create_target(client, ASHA, BODY | {"rawText": "Minimum qualifications:\nPython\n"})
    with engine.begin() as connection:
        connection.execute(
            text("update targets set requirements = null where id = :id"), {"id": target["id"]}
        )
    r = client.get(f"/v1/targets/{target['id']}/check", params={"resumeId": resume_id}, headers=ASHA)
    assert r.status_code == 200 and r.json()["requirements"][0]["mark"] == "met"


def test_more_targets_take_no_more_queries(client: TestClient) -> None:
    resume_id = create_resume(client, ASHA)
    create_target(client, ASHA)
    with counted() as few:
        assert client.get("/v1/targets", params={"resumeId": resume_id}, headers=ASHA).is_success
    create_target(client, ASHA)
    create_target(client, ASHA)
    with counted() as many:
        listed = client.get("/v1/targets", params={"resumeId": resume_id}, headers=ASHA).json()
    assert len(listed) == 3 and len(many) == len(few)
