import hashlib
import threading
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from slate.api.app import create_app
from tests.domain.test_resume_pdf import LINES, make_pdf
from tests.test_auth import bearer, make_settings

TEXT = "Asha Verma\n\nSkills: Python, SQL\nLearning Docker\n\nEducation\nB.Tech CSE, IIITM Gwalior, 2027\n"
ASHA = bearer("dev:asha@example.com")
BEN = bearer("dev:ben@example.com")
GUEST = bearer("dev-guest:1")
REVIEW = {"confirm": ["python"], "remove": ["sql", "docker"], "add": ["git"], "confirmed": True}


@pytest.fixture(autouse=True)
def clean_users(engine: Engine) -> Iterator[None]:
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from users"))


@pytest.fixture
def client(migrated_url: str) -> TestClient:
    return TestClient(create_app(make_settings(migrated_url)))


def create(client: TestClient, headers: dict[str, str], body: str = TEXT) -> dict[str, Any]:
    r = client.post("/v1/resumes", json={"text": body}, headers=headers)
    assert r.status_code == 201, r.text
    data: dict[str, Any] = r.json()
    return data


def upload(client: TestClient, headers: dict[str, str], data: bytes) -> Any:
    return client.post(
        "/v1/resumes/pdf", files={"file": ("resume.pdf", data, "application/pdf")}, headers=headers
    )


def test_create_from_text(client: TestClient) -> None:
    r = client.post("/v1/resumes", json={"text": TEXT}, headers=ASHA)
    assert r.status_code == 201
    assert r.headers["cache-control"] == "no-store"
    data = r.json()
    assert data["rootId"] == data["id"]
    assert data["parentId"] is None
    assert data["version"] == 1
    assert data["createdAt"]
    assert data["sourceText"] == TEXT
    assert data["sourceSha256"] == hashlib.sha256(TEXT.encode()).hexdigest()
    assert data["name"] == "Asha Verma"
    assert data["skills"] == [
        {
            "skill": "python",
            "source": "known_phrase",
            "reviewStatus": "not_reviewed",
            "evidence": "python",
            "line": 2,
        },
        {
            "skill": "sql",
            "source": "known_phrase",
            "reviewStatus": "not_reviewed",
            "evidence": "sql",
            "line": 2,
        },
    ]
    [docker] = data["uncertainSkills"]
    assert (docker["skill"], docker["source"], docker["evidence"], docker["line"]) == (
        "docker",
        "known_phrase",
        "docker",
        3,
    )
    assert docker["reason"]
    assert data["education"] == [{"degree": "B.TECH", "institute": "IIITM Gwalior, 2027", "year": 2027}]
    assert data["experience"] == []
    assert data["educationPreview"] == {
        "status": "source_section_needs_review",
        "sourceLines": ["B.Tech CSE, IIITM Gwalior, 2027"],
    }
    assert data["experiencePreview"] == {"status": "not_recognized", "sourceLines": []}


def test_skill_lines_match_whole_phrases(client: TestClient) -> None:
    data = create(client, ASHA, "Asha Verma\n\nBuilt APIs on PostgreSQL daily\nSkills: SQL, Git\n")
    assert {s["skill"]: s["line"] for s in data["skills"]} == {"git": 3, "postgresql": 2, "sql": 3}


def test_create_rejects_short_text(client: TestClient) -> None:
    r = client.post("/v1/resumes", json={"text": "too short"}, headers=ASHA)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "resume_too_short"


def test_create_from_pdf(client: TestClient) -> None:
    r = upload(client, ASHA, make_pdf(LINES))
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["name"] == "Asha Verma"
    assert "Intern at ExampleCo (3 months)" in data["sourceText"]
    assert {s["skill"] for s in data["skills"]} >= {"python", "git", "excel"}
    lines = data["sourceText"].split("\n")
    for skill in data["skills"]:
        assert skill["evidence"].casefold() in lines[skill["line"]].casefold()


@pytest.mark.parametrize(
    "data", [b"plain text, not a PDF at all", make_pdf(LINES)[:60], b""], ids=["text", "truncated", "empty"]
)
def test_broken_pdf(client: TestClient, data: bytes) -> None:
    r = upload(client, ASHA, data)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "resume_unreadable"
    assert r.json()["error"]["message"]


def test_pdf_without_file(client: TestClient) -> None:
    r = client.post("/v1/resumes/pdf", data={"other": "x"}, headers=ASHA)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_request"


def test_list_newest_first(client: TestClient) -> None:
    first = create(client, ASHA)
    second = create(
        client, ASHA, "Ravi Kumar\n\nSkills: Java\n\nExperience\nIntern at ExampleCo (3 months)\n"
    )
    r = client.get("/v1/resumes", headers=ASHA)
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    assert r.json() == [
        {
            "id": second["id"],
            "parentId": None,
            "rootId": second["id"],
            "version": 1,
            "createdAt": second["createdAt"],
            "name": "Ravi Kumar",
            "skillCount": 1,
        },
        {
            "id": first["id"],
            "parentId": None,
            "rootId": first["id"],
            "version": 1,
            "createdAt": first["createdAt"],
            "name": "Asha Verma",
            "skillCount": 2,
        },
    ]


def test_get(client: TestClient) -> None:
    created = create(client, ASHA)
    r = client.get(f"/v1/resumes/{created['id']}", headers=ASHA)
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    assert r.json() == created


def test_review_creates_a_new_version(client: TestClient) -> None:
    first = create(client, ASHA)
    r = client.post(f"/v1/resumes/{first['id']}/review", json=REVIEW, headers=ASHA)
    assert r.status_code == 201, r.text
    second = r.json()
    assert second["id"] != first["id"]
    assert (second["parentId"], second["rootId"], second["version"]) == (first["id"], first["id"], 2)
    assert second["sourceText"] == TEXT
    assert second["skills"] == [
        {
            "skill": "git",
            "source": "user_statement",
            "reviewStatus": "self_reported",
            "evidence": "git",
            "line": None,
        },
        {
            "skill": "python",
            "source": "known_phrase",
            "reviewStatus": "user_confirmed",
            "evidence": "python",
            "line": 2,
        },
    ]
    assert second["uncertainSkills"] == []

    third = client.post(
        f"/v1/resumes/{second['id']}/review", json=REVIEW | {"remove": []}, headers=ASHA
    ).json()
    assert (third["parentId"], third["rootId"], third["version"]) == (second["id"], first["id"], 3)

    assert client.get(f"/v1/resumes/{first['id']}", headers=ASHA).json() == first
    listed = client.get("/v1/resumes", headers=ASHA).json()
    assert [(i["id"], i["version"], i["skillCount"]) for i in listed] == [
        (third["id"], 3, 2),
        (second["id"], 2, 2),
        (first["id"], 1, 2),
    ]


@pytest.mark.parametrize(
    "body",
    [{"confirm": ["python"]}, REVIEW | {"confirmed": False}],
    ids=["missing", "false"],
)
def test_review_without_confirmation_is_refused(client: TestClient, body: dict[str, Any]) -> None:
    first = create(client, ASHA)
    r = client.post(f"/v1/resumes/{first['id']}/review", json=body, headers=ASHA)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "confirmation_required"
    assert len(client.get("/v1/resumes", headers=ASHA).json()) == 1


def test_review_confirmed_must_be_a_boolean(client: TestClient) -> None:
    first = create(client, ASHA)
    r = client.post(f"/v1/resumes/{first['id']}/review", json=REVIEW | {"confirmed": "true"}, headers=ASHA)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_request"


def test_review_of_a_skill_not_on_the_resume(client: TestClient) -> None:
    first = create(client, ASHA)
    r = client.post(
        f"/v1/resumes/{first['id']}/review", json={"confirm": ["java"], "confirmed": True}, headers=ASHA
    )
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "skill_not_on_resume"


def test_other_users_get_404(client: TestClient) -> None:
    mine = create(client, ASHA)
    for body in (REVIEW, {}):
        r = client.post(f"/v1/resumes/{mine['id']}/review", json=body, headers=BEN)
        assert r.status_code == 404
        assert r.json()["error"]["code"] == "not_found"
    r = client.get(f"/v1/resumes/{mine['id']}", headers=BEN)
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"
    assert client.get("/v1/resumes", headers=BEN).json() == []
    assert client.get(f"/v1/resumes/{mine['id']}", headers=ASHA).status_code == 200


@pytest.mark.parametrize("path", ["/v1/resumes/not-a-uuid", "/v1/resumes/123"])
def test_malformed_id(client: TestClient, path: str) -> None:
    for r in (client.get(path, headers=ASHA), client.post(f"{path}/review", json=REVIEW, headers=ASHA)):
        assert r.status_code == 422
        assert r.json()["error"]["code"] == "invalid_request"


def test_sign_in_required(client: TestClient) -> None:
    mine = create(client, ASHA)
    responses = [
        client.post("/v1/resumes", json={"text": TEXT}),
        upload(client, {}, make_pdf(LINES)),
        client.get("/v1/resumes"),
        client.get(f"/v1/resumes/{mine['id']}"),
        client.post(f"/v1/resumes/{mine['id']}/review", json=REVIEW),
    ]
    assert [r.status_code for r in responses] == [401] * 5


def test_guest_keeps_one_lineage(client: TestClient) -> None:
    first = create(client, GUEST)
    r = client.post(f"/v1/resumes/{first['id']}/review", json=REVIEW, headers=GUEST)
    assert r.status_code == 201
    for r in (
        client.post("/v1/resumes", json={"text": TEXT}, headers=GUEST),
        upload(client, GUEST, make_pdf(LINES)),
    ):
        assert r.status_code == 403
        assert r.json() == {
            "error": {"code": "guest_limit", "message": "Create an account to keep more than one resume."}
        }
    assert len(client.get("/v1/resumes", headers=GUEST).json()) == 2
    # Another guest has a limit of their own.
    create(client, bearer("dev-guest:2"))


def test_guest_limit_holds_under_concurrency(client: TestClient) -> None:
    client.get("/v1/me", headers=GUEST)
    barrier = threading.Barrier(2)
    statuses: list[int] = []

    def call() -> None:
        barrier.wait()
        statuses.append(client.post("/v1/resumes", json={"text": TEXT}, headers=GUEST).status_code)

    threads = [threading.Thread(target=call) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(statuses) == [201, 403]


def test_openapi_is_camel_case(client: TestClient) -> None:
    spec = client.get("/openapi.json").json()
    schemas = spec["components"]["schemas"]
    assert set(schemas["Resume"]["properties"]) == {
        "id",
        "parentId",
        "rootId",
        "version",
        "createdAt",
        "sourceSha256",
        "sourceText",
        "name",
        "skills",
        "uncertainSkills",
        "education",
        "experience",
        "educationPreview",
        "experiencePreview",
        "score",
        "insight",
    }
    assert set(schemas["ResumeListItem"]["properties"]) == {
        "id",
        "parentId",
        "rootId",
        "version",
        "createdAt",
        "name",
        "skillCount",
    }
    assert "reviewStatus" in schemas["ResumeSkill"]["properties"]
    assert "sourceLines" in schemas["SectionPreview"]["properties"]
    for name in ("Resume", "ResumeListItem", "ResumeSkill", "UncertainResumeSkill", "SectionPreview"):
        assert not [p for p in schemas[name]["properties"] if "_" in p], name
    paths = spec["paths"]
    for path, method, status in [
        ("/v1/resumes", "post", "201"),
        ("/v1/resumes/pdf", "post", "201"),
        ("/v1/resumes", "get", "200"),
        ("/v1/resumes/{resume_id}", "get", "200"),
        ("/v1/resumes/{resume_id}/review", "post", "201"),
    ]:
        assert "schema" in paths[path][method]["responses"][status]["content"]["application/json"], path


def test_pdf_text_returns_the_extracted_text_and_stores_nothing(client: TestClient) -> None:
    r = client.post(
        "/v1/resumes/pdf/text",
        files={"file": ("resume.pdf", make_pdf(LINES), "application/pdf")},
        headers=ASHA,
    )
    assert r.status_code == 200, r.text
    assert LINES[0] in r.json()["text"]
    assert r.headers["cache-control"] == "no-store"
    assert client.get("/v1/resumes", headers=ASHA).json() == []


def test_pdf_text_needs_sign_in_and_a_real_pdf(client: TestClient) -> None:
    files = {"file": ("resume.pdf", b"not a pdf", "application/pdf")}
    assert client.post("/v1/resumes/pdf/text", files=files).status_code == 401
    r = client.post("/v1/resumes/pdf/text", files=files, headers=ASHA)
    assert r.status_code == 422
    assert "error" in r.json()
