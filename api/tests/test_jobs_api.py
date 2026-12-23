import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from slate.api.app import create_app
from tests.test_auth import bearer, make_settings

TEXT = "Asha Verma\n\nSkills: Python, SQL\nLearning Docker\n\nEducation\nB.Tech CSE, IIITM Gwalior, 2027\n"
ASHA = bearer("dev:asha@example.com")
BEN = bearer("dev:ben@example.com")
GUEST = bearer("dev-guest:1")
SAMPLE_ORDER = ["job_001", "job_002", "job_003", "job_004", "job_005"]


@pytest.fixture(autouse=True)
def clean_users(engine: Engine) -> Iterator[None]:
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from users"))


@pytest.fixture
def client(migrated_url: str) -> TestClient:
    return TestClient(create_app(make_settings(migrated_url)))


@pytest.fixture
def extra_listings(engine: Engine) -> Iterator[None]:
    with engine.begin() as connection:
        connection.execute(
            text(
                "insert into jobs (source, source_id, title, company, location, deadline, url, skills, "
                "observed, updated_at) values "
                "('test', 'blr', 'Backend Intern', 'Acme', 'Bengaluru', null, 'https://example.com/blr', "
                "'{python}', 'present', now()), "
                "('test', 'remote_in', 'Support Engineer', 'Acme', 'Remote, India', null, "
                "'https://example.com/remote_in', '{linux}', 'present', now()), "
                "('test', 'closed', 'Closed Role', 'Acme', 'Pune', '2020-01-01', "
                "'https://example.com/closed', '{sql}', 'present', now()), "
                "('test', 'stale', 'Stale Role', 'Acme', 'Pune', null, 'https://example.com/stale', "
                "'{sql}', 'present', now() - interval '45 days'), "
                "('test', 'failed', 'Failed Role', 'Acme', 'Pune', null, 'https://example.com/failed', "
                "'{sql}', 'fetch_failed', now())"
            )
        )
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from jobs where source = 'test'"))


def create_resume(client: TestClient, headers: dict[str, str]) -> str:
    r = client.post("/v1/resumes", json={"text": TEXT}, headers=headers)
    assert r.status_code == 201, r.text
    resume_id: str = r.json()["id"]
    return resume_id


def job_ids(engine: Engine) -> dict[str, str]:
    with engine.connect() as connection:
        rows = connection.execute(text("select source_id, id from jobs"))
        return {source_id: str(job_id) for source_id, job_id in rows}


def search(client: TestClient, headers: dict[str, str] = ASHA, **params: str) -> list[dict[str, Any]]:
    r = client.get("/v1/jobs", params=params, headers=headers)
    assert r.status_code == 200, r.text
    assert r.headers["cache-control"] == "no-store"
    cards: list[dict[str, Any]] = r.json()
    return cards


def titles(cards: list[dict[str, Any]]) -> list[str]:
    return [c["title"] for c in cards]


def test_without_resume_match_fields_are_null(client: TestClient, engine: Engine) -> None:
    cards = search(client)
    ids = job_ids(engine)
    assert [c["id"] for c in cards] == [ids[s] for s in SAMPLE_ORDER]
    assert cards[0] == {
        "id": ids["job_001"],
        "title": "Data Analyst",
        "company": "ExampleCo",
        "location": "Indore",
        "deadline": "2027-02-28",
        "url": "https://example.com/jobs/001",
        "matchScore": None,
        "fitRank": None,
        "matchedSkills": None,
        "missingSkills": None,
        "reason": None,
        "freshness": "active",
        "level": "entry",
        "sourceName": "",
        "postedAt": None,
    }
    assert all(c["matchScore"] is None and c["reason"] is None for c in cards)


def test_guests_may_search(client: TestClient) -> None:
    assert len(search(client, GUEST)) == len(SAMPLE_ORDER)


def test_sign_in_required(client: TestClient) -> None:
    r = client.get("/v1/jobs")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"


def test_with_resume_matches_its_skills_best_first(client: TestClient, engine: Engine) -> None:
    resume_id = create_resume(client, ASHA)
    cards = search(client, resumeId=resume_id)
    ids = {v: k for k, v in job_ids(engine).items()}
    assert [(ids[c["id"]], c["matchScore"]) for c in cards] == [
        ("job_001", 0.5),
        ("job_004", 0.5),
        ("job_005", 0.25),  # one of its gaps is a soft skill, so it ranks above job_002
        ("job_002", 0.25),
        ("job_003", 0.0),
    ]
    ranks = [c["fitRank"] for c in cards]
    assert ranks == sorted(ranks, reverse=True) and ranks[0] > ranks[-1] == 0.0
    first = cards[0]
    assert first["matchedSkills"] == ["python", "sql"]
    assert first["missingSkills"] == ["excel", "statistics"]
    assert first["reason"] == "Matches 2 of 4 required skills: python, sql. Missing: excel, statistics."


def test_guest_matches_own_resume(client: TestClient) -> None:
    resume_id = create_resume(client, GUEST)
    assert search(client, GUEST, resumeId=resume_id)[0]["matchScore"] == 0.5


def test_same_input_same_output(client: TestClient) -> None:
    resume_id = create_resume(client, ASHA)
    for params in ({}, {"resumeId": resume_id}, {"query": "analyst", "location": "Pune"}):
        assert search(client, **params) == search(client, **params)


def test_query_matches_title_or_skill(client: TestClient) -> None:
    assert titles(search(client, query="analyst")) == ["Data Analyst", "Business Analyst"]
    assert titles(search(client, query="PyTorch")) == ["Machine Learning Engineer"]
    assert search(client, query="java") == []


def test_location_filter(client: TestClient) -> None:
    assert titles(search(client, location="indore")) == ["Data Analyst", "Machine Learning Engineer"]
    assert titles(search(client, query="analyst", location="Indore")) == ["Data Analyst"]


@pytest.mark.usefixtures("extra_listings")
@pytest.mark.parametrize("location", ["Bangalore", "bengaluru", " BANGALORE "])
def test_bangalore_finds_bengaluru(client: TestClient, location: str) -> None:
    cards = search(client, location=location)
    assert [(c["title"], c["location"]) for c in cards] == [("Backend Intern", "Bengaluru")]


@pytest.mark.usefixtures("extra_listings")
def test_plain_remote_does_not_match_remote_india(client: TestClient) -> None:
    assert [(c["title"], c["location"]) for c in search(client, location="Remote")] == [
        ("Backend Developer Intern", "Remote")
    ]
    assert [(c["title"], c["location"]) for c in search(client, location="Remote, India")] == [
        ("Support Engineer", "Remote, India")
    ]


@pytest.mark.usefixtures("extra_listings")
def test_freshness_comes_from_the_stored_listing(client: TestClient) -> None:
    by_title = {c["title"]: c["freshness"] for c in search(client, location="Pune")}
    # Closed and no-longer-listed listings are hidden: a student cannot apply to them.
    assert by_title == {
        "Business Analyst": "active",
        "Stale Role": "stale",
        "Failed Role": "unknown",
    }


def test_other_users_resume_gives_404(client: TestClient) -> None:
    mine = create_resume(client, ASHA)
    for resume_id in (mine, str(uuid.uuid4())):
        r = client.get("/v1/jobs", params={"resumeId": resume_id}, headers=BEN)
        assert r.status_code == 404
        assert r.headers["cache-control"] == "no-store"
        assert r.json() == {"error": {"code": "not_found", "message": "Resume not found."}}


def test_malformed_resume_id(client: TestClient) -> None:
    r = client.get("/v1/jobs", params={"resumeId": "not-a-uuid"}, headers=ASHA)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_request"


def test_openapi_is_camel_case(client: TestClient) -> None:
    spec = client.get("/openapi.json").json()
    assert set(spec["components"]["schemas"]["JobCard"]["properties"]) == {
        "id",
        "title",
        "company",
        "location",
        "deadline",
        "url",
        "matchScore",
        "fitRank",
        "matchedSkills",
        "missingSkills",
        "reason",
        "freshness",
        "level",
        "sourceName",
        "postedAt",
    }
    operation = spec["paths"]["/v1/jobs"]["get"]
    assert [p["name"] for p in operation["parameters"]] == ["query", "location", "resumeId"]
    assert "schema" in operation["responses"]["200"]["content"]["application/json"]


@pytest.fixture
def real_listings(engine: Engine) -> Iterator[None]:
    with engine.begin() as connection:
        connection.execute(
            text(
                "insert into jobs (source, source_id, title, company, location, deadline, url, skills, "
                "observed, level, source_name, posted_at) values "
                "('lever:acme', 'new', 'Data Intern', 'Acme', 'Pune', null, 'https://e.com/new', '{sql}', "
                "'present', 'intern', 'Acme careers page', '2026-12-12T00:00:00Z'), "
                "('lever:acme', 'old', 'Data Trainee', 'Acme', 'Pune', null, 'https://e.com/old', '{sql}', "
                "'present', 'entry', 'Acme careers page', '2026-12-01T00:00:00Z'), "
                "('lever:acme', 'gone', 'Gone Role', 'Acme', 'Pune', null, 'https://e.com/gone', '{sql}', "
                "'missing_after_complete_refresh', 'entry', 'Acme careers page', '2026-12-01T00:00:00Z')"
            )
        )
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from jobs where source = 'lever:acme'"))


@pytest.mark.usefixtures("real_listings")
def test_cards_carry_level_source_name_and_posted_at(client: TestClient) -> None:
    card = next(c for c in search(client) if c["title"] == "Data Intern")
    assert card["level"] == "intern" and card["sourceName"] == "Acme careers page"
    assert card["postedAt"].startswith("2026-12-12")


@pytest.mark.usefixtures("real_listings")
def test_no_longer_listed_is_hidden(client: TestClient) -> None:
    assert "Gone Role" not in titles(search(client))


@pytest.mark.usefixtures("real_listings")
def test_without_resume_newest_first(client: TestClient) -> None:
    assert titles(search(client))[:2] == ["Data Intern", "Data Trainee"]


def test_results_capped_at_500(client: TestClient, engine: Engine) -> None:
    with engine.begin() as connection:
        connection.execute(
            text(
                "insert into jobs (source, source_id, title, company, location, url, skills, observed) "
                "select 'lever:bulk', g::text, 'Bulk Role', 'Bulk', 'Pune', 'https://e.com', '{}', 'present' "
                "from generate_series(1, 501) g"
            )
        )
    try:
        assert len(search(client)) == 500
    finally:
        with engine.begin() as connection:
            connection.execute(text("delete from jobs where source = 'lever:bulk'"))
