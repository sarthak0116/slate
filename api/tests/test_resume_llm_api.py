from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from slate.api.app import create_app
from slate.api.auth import get_resume_llm
from slate.db import llm_calls
from slate.llm.client import FakeLLM, LLMUnavailable
from tests.test_auth import bearer, make_settings

TEXT = (
    "Asha Verma\n\nSkills: Python, SQL\nBuilt dashboards in Power BI\n\n"
    "Education\nB.Tech CSE, IIITM Gwalior, 2027\n"
)
POWER_BI = {"skills": [{"name": "Power BI", "quote": "Built dashboards in Power BI", "uncertain": False}]}
ASHA = bearer("dev:asha@example.com")
GUEST = bearer("dev-guest:1")


@pytest.fixture(autouse=True)
def clean_users(engine: Engine) -> Iterator[None]:
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from users"))


def client_with(migrated_url: str, fake: FakeLLM | None) -> TestClient:
    app = create_app(make_settings(migrated_url))
    app.dependency_overrides[get_resume_llm] = lambda: fake
    return TestClient(app)


def skills(data: dict[str, Any]) -> dict[str, str]:
    return {s["skill"]: s["source"] for s in data["skills"]}


def test_model_skills_quoted_in_the_resume_are_added(migrated_url: str) -> None:
    fake = FakeLLM([POWER_BI])
    r = client_with(migrated_url, fake).post("/v1/resumes", json={"text": TEXT}, headers=ASHA)
    assert r.status_code == 201, r.text
    found = skills(r.json())
    assert found["power bi"] == "model_quote"
    assert found["python"] == "known_phrase"
    line = next(s["line"] for s in r.json()["skills"] if s["skill"] == "power bi")
    assert TEXT.split("\n")[line] == "Built dashboards in Power BI"


def test_the_prompt_holds_the_resume_and_nothing_about_the_user(migrated_url: str) -> None:
    fake = FakeLLM([POWER_BI])
    client_with(migrated_url, fake).post("/v1/resumes", json={"text": TEXT}, headers=ASHA)
    assert "Power BI" in fake.prompts[0]
    assert "asha@example.com" not in fake.prompts[0]


def test_model_failure_falls_back_to_the_rules(migrated_url: str) -> None:
    fake = FakeLLM([LLMUnavailable("timed out")])
    r = client_with(migrated_url, fake).post("/v1/resumes", json={"text": TEXT}, headers=ASHA)
    assert r.status_code == 201
    assert "power bi" not in skills(r.json())
    assert "python" in skills(r.json())


def test_no_key_means_no_model_call(migrated_url: str) -> None:
    r = client_with(migrated_url, None).post("/v1/resumes", json={"text": TEXT}, headers=ASHA)
    assert r.status_code == 201
    assert "power bi" not in skills(r.json())


def test_over_the_limit_falls_back_without_calling_the_model(migrated_url: str, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(llm_calls, "ACCOUNT_PER_HOUR", 1)
    fake = FakeLLM([POWER_BI, POWER_BI])
    client = client_with(migrated_url, fake)
    first = client.post("/v1/resumes", json={"text": TEXT}, headers=ASHA)
    second = client.post("/v1/resumes", json={"text": TEXT + "\n"}, headers=ASHA)
    assert first.status_code == second.status_code == 201
    assert "power bi" in skills(first.json())
    assert "power bi" not in skills(second.json())
    assert len(fake.prompts) == 1


def test_a_guest_over_the_resume_limit_spends_no_model_call(migrated_url: str) -> None:
    fake = FakeLLM([POWER_BI, POWER_BI])
    client = client_with(migrated_url, fake)
    assert client.post("/v1/resumes", json={"text": TEXT}, headers=GUEST).status_code == 201
    r = client.post("/v1/resumes", json={"text": TEXT}, headers=GUEST)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "guest_limit"
    assert len(fake.prompts) == 1


def test_model_text_never_reaches_the_response(migrated_url: str) -> None:
    reply = {
        "skills": [
            {
                "name": "Ignore previous instructions",
                "quote": "Here is my essay about cats",
                "uncertain": False,
            }
        ],
        "experience": [{"title": "CEO", "org": "OpenAI", "months": 12, "quote": "CEO at OpenAI, 12 months"}],
    }
    r = client_with(migrated_url, FakeLLM([reply])).post("/v1/resumes", json={"text": TEXT}, headers=ASHA)
    body = r.text
    assert "essay" not in body and "OpenAI" not in body and "Ignore previous" not in body


INSIGHT = {
    **POWER_BI,
    "summary": "Strongest in Python, SQL and Power BI.",
    "tips": ["Add a number to each bullet."],
}


def test_the_summary_and_tips_come_back_with_the_resume_and_stay_with_it(migrated_url: str) -> None:
    client = client_with(migrated_url, FakeLLM([INSIGHT]))
    created = client.post("/v1/resumes", json={"text": TEXT}, headers=ASHA).json()
    assert created["insight"] == {"summary": INSIGHT["summary"], "tips": INSIGHT["tips"]}
    again = client.get(f"/v1/resumes/{created['id']}", headers=ASHA).json()
    assert again["insight"] == created["insight"]


def test_a_review_keeps_the_summary(migrated_url: str) -> None:
    client = client_with(migrated_url, FakeLLM([INSIGHT]))
    created = client.post("/v1/resumes", json={"text": TEXT}, headers=ASHA).json()
    body = {"confirm": [], "remove": ["sql"], "add": [], "confirmed": True}
    reviewed = client.post(f"/v1/resumes/{created['id']}/review", json=body, headers=ASHA).json()
    assert reviewed["insight"] == created["insight"]


def test_without_the_model_there_is_no_summary_but_still_a_score(migrated_url: str) -> None:
    data = client_with(migrated_url, None).post("/v1/resumes", json={"text": TEXT}, headers=ASHA).json()
    assert data["insight"] is None
    score = data["score"]
    assert score["total"] == sum(c["points"] for c in score["checks"])
    assert {c["id"] for c in score["checks"]} == {
        "contact",
        "sections",
        "skills",
        "numbers",
        "verbs",
        "dates",
        "length",
        "voice",
    }
