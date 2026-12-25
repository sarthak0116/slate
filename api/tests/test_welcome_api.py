from collections.abc import Iterator
from datetime import date
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from slate.api.app import create_app
from tests.test_auth import make_settings
from tests.test_jobs_api import ASHA, BEN, GUEST

SMILE = [[44.0, 72.0], [60.0, 78.5], [76.0, 72.0]]
BODY: dict[str, Any] = {
    "name": "  Asha  Rao ",
    "bornOn": "2004-02-29",
    "gender": "woman",
    "goal": "intern",
    "smile": SMILE,
}


@pytest.fixture(autouse=True)
def clean_users(engine: Engine) -> Iterator[None]:
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from users"))


@pytest.fixture
def client(migrated_url: str) -> TestClient:
    return TestClient(create_app(make_settings(migrated_url)))


def test_a_new_person_has_not_been_welcomed(client: TestClient) -> None:
    for who in (ASHA, GUEST):
        me = client.get("/v1/me", headers=who).json()
        assert (me["welcomed"], me["name"], me["goal"], me["smile"]) == (False, None, None, None)


def test_the_welcome_is_kept(client: TestClient, engine: Engine) -> None:
    r = client.put("/v1/me/welcome", json=BODY, headers=GUEST)
    assert r.status_code == 200, r.text
    me = r.json()
    assert (me["welcomed"], me["name"], me["goal"], me["smile"]) == (True, "Asha Rao", "intern", SMILE)
    assert client.get("/v1/me", headers=GUEST).json() == me
    with engine.connect() as connection:
        row = connection.execute(text("select born_on, gender from users where name = 'Asha Rao'")).one()
    assert tuple(row) == (date(2004, 2, 29), "woman")


def test_what_was_told_in_private_is_not_sent_back(client: TestClient) -> None:
    me = client.put("/v1/me/welcome", json=BODY, headers=ASHA).json()
    assert "2004" not in str(me) and "woman" not in str(me)


def test_a_welcome_is_only_for_the_person_who_had_it(client: TestClient) -> None:
    client.put("/v1/me/welcome", json=BODY, headers=ASHA)
    assert client.get("/v1/me", headers=BEN).json()["welcomed"] is False


def test_goal_and_smile_can_be_left_out(client: TestClient) -> None:
    body = {k: v for k, v in BODY.items() if k not in ("goal", "smile")}
    me = client.put("/v1/me/welcome", json=body, headers=ASHA).json()
    assert (me["welcomed"], me["goal"], me["smile"]) == (True, None, None)


def test_someone_under_18_is_refused_and_nothing_is_kept(client: TestClient, engine: Engine) -> None:
    young = f"{date.today().year - 16}-01-01"
    r = client.put("/v1/me/welcome", json=BODY | {"bornOn": young}, headers=ASHA)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "too_young"
    assert client.get("/v1/me", headers=ASHA).json()["welcomed"] is False
    with engine.connect() as connection:
        assert connection.execute(text("select count(*) from users where born_on is not null")).scalar() == 0


@pytest.mark.parametrize(
    "wrong",
    [
        {"name": "   "},
        {"name": "a" * 61},
        {"bornOn": "2003-02-29"},
        {"bornOn": "1899-12-31"},
        {"bornOn": "2999-01-01"},
        {"gender": "other"},
        {"goal": "ceo"},
        {"smile": [[60, 75]]},
        {"smile": [[60, 75]] * 41},
        {"smile": [[0, 75], [60, 75]]},
        {"smile": [[60, 75, 1], [60, 75, 1]]},
    ],
)
def test_refuses_what_is_not_an_answer(client: TestClient, wrong: dict[str, Any]) -> None:
    r = client.put("/v1/me/welcome", json=BODY | wrong, headers=ASHA)
    assert r.status_code == 422, r.text
    assert client.get("/v1/me", headers=ASHA).json()["welcomed"] is False


def test_needs_a_session(client: TestClient) -> None:
    assert client.put("/v1/me/welcome", json=BODY).status_code == 401
