import hashlib
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from slate.api.app import create_app
from tests.test_auth import make_settings
from tests.test_jobs_api import ASHA, BEN, GUEST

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
    assert items[0] == {k: v for k, v in second.items() if k != "rawText"}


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
