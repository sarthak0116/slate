import threading
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from slate.api.app import create_app
from slate.api.auth import get_follow_up_llm, get_resume_llm
from slate.db import llm_calls
from slate.domain.interview import INTRODUCTION, role_questions
from slate.llm.client import FakeLLM, LLMUnavailable
from tests.domain.test_interview_session import SQL_GAP, VOICE
from tests.test_auth import make_settings
from tests.test_jobs_api import ASHA, BEN, GUEST, create_resume

# Scores 3 on the first Data Analyst question: action and evidence, but brief, so it earns a follow-up.
DETAILED = (
    "I wrote a SQL query that joined the orders and customers tables, checked totals against the source "
    "report, and measured the result: the query reduced the reporting time from 40 minutes to 5 minutes "
    "because I added an index."
)
# Scores 3 on the "why did you choose that approach" follow-up to DETAILED.
TRADE_OFF = (
    "I chose that approach because an index was cheaper than a summary table; the trade-off I accepted "
    "was slower writes, which I measured at 2 percent."
)


@pytest.fixture(autouse=True)
def clean_users(engine: Engine) -> Iterator[None]:
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from users"))


@pytest.fixture
def client(migrated_url: str) -> TestClient:
    return TestClient(create_app(make_settings(migrated_url)))


def start(
    client: TestClient, headers: dict[str, str] = ASHA, role: str = "Data Analyst", mode: str = "text"
) -> dict[str, Any]:
    r = client.post("/v1/interview/mock", json={"targetRole": role, "mode": mode}, headers=headers)
    assert r.status_code == 201, r.text
    data: dict[str, Any] = r.json()
    return data


INTRO = "I am a computer science student in Pune, and I built a sales dashboard. I want this job."


def past_introduction(client: TestClient, interview_id: str) -> dict[str, Any]:
    """The interview with its first subject after the introduction pending."""
    for _ in range(3):
        session = answered(client, interview_id, INTRO)
    return session


def answer(
    client: TestClient, interview_id: str, body: dict[str, Any], headers: dict[str, str] = ASHA
) -> Any:
    return client.post(f"/v1/interview/{interview_id}/answer", json=body, headers=headers)


def answered(client: TestClient, interview_id: str, text_: str, **extra: Any) -> dict[str, Any]:
    """Answer the pending question, unless extra names another position."""
    if "position" not in extra:
        current = client.get(f"/v1/interview/{interview_id}", headers=ASHA).json()
        extra["position"] = current["currentQuestion"]["position"]
    r = answer(client, interview_id, {"answer": text_, **extra})
    assert r.status_code == 200, r.text
    data: dict[str, Any] = r.json()
    return data


def end(client: TestClient, interview_id: str, headers: dict[str, str] = ASHA) -> dict[str, Any]:
    r = client.post(f"/v1/interview/{interview_id}/end", headers=headers)
    assert r.status_code == 200, r.text
    data: dict[str, Any] = r.json()
    return data


def test_start(client: TestClient) -> None:
    r = client.post("/v1/interview/mock", json={"targetRole": " Data Analyst ", "mode": "text"}, headers=ASHA)
    assert r.status_code == 201, r.text
    assert r.headers["cache-control"] == "no-store"
    data = r.json()
    assert data == {
        "id": data["id"],
        "role": "Data Analyst",
        "roleKey": "data_analyst",
        "mode": "text",
        "coachMode": "deterministic_fallback",
        "carriedWeakAreas": [],
        "ended": False,
        "questionCount": 10,
        "turns": [
            {
                "position": 0,
                "question": INTRODUCTION.text,
                "topic": "introduction",
                "isFollowUp": False,
                "why": None,
                "answer": None,
                "review": None,
                "deliveryMetrics": None,
                "delivery": None,
            }
        ],
        "currentQuestion": {
            "position": 0,
            "question": INTRODUCTION.text,
            "topic": "introduction",
            "isFollowUp": False,
            "why": None,
        },
    }
    uuid.UUID(data["id"])


def test_full_flow(client: TestClient) -> None:
    interview_id = start(client)["id"]
    session = past_introduction(client, interview_id)
    assert session["currentQuestion"] == {
        "position": 3,
        "question": role_questions("data_analyst")[0].text,
        "topic": "sql",
        "isFollowUp": False,
        "why": None,
    }

    session = answered(client, interview_id, SQL_GAP, position=3)
    turn = session["turns"][3]
    assert turn["answer"] == SQL_GAP
    review = turn["review"]
    assert review["score"] == 2
    assert set(review) == {"score", "reasons", "feedback", "strengths", "improvements", "followUp"}
    assert review["reasons"] and review["feedback"] and review["improvements"]
    assert review["followUp"].startswith('You mentioned "')
    assert session["currentQuestion"] == {
        "position": 4,
        "question": review["followUp"],
        "topic": "sql",
        "isFollowUp": True,
        "why": None,
    }
    assert client.get(f"/v1/interview/{interview_id}", headers=ASHA).json() == session

    r = client.post(f"/v1/interview/{interview_id}/end", headers=ASHA)
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    data = r.json()
    assert data["session"]["ended"] is True
    assert data["session"]["currentQuestion"] is None
    assert data["session"]["turns"] == session["turns"]
    feedback = data["feedback"]
    assert feedback["coachMode"] == "deterministic_fallback"
    assert feedback["carriedWeakAreas"] == []
    assert feedback["weakAreas"] == ["introduction", "sql"]
    assert feedback["summary"].startswith("4 answer(s) recorded")
    scores = [t["review"]["score"] for t in session["turns"][:4]]
    assert feedback["averageScore"] == pytest.approx(sum(scores) / 4, abs=0.051)
    assert feedback["strengths"] and feedback["improvements"]
    assert feedback["reviews"] == session["turns"][:4]

    # Ending again changes nothing.
    assert end(client, interview_id) == data
    r = answer(client, interview_id, {"answer": "one more", "position": 4})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "interview_ended"
    assert client.get(f"/v1/interview/{interview_id}", headers=ASHA).json() == data["session"]


@pytest.mark.parametrize(
    "body", [{"answer": "short"}, {"answer": "short", "position": None}], ids=["missing", "null"]
)
def test_answer_requires_a_position(client: TestClient, body: dict[str, Any]) -> None:
    session = start(client)
    r = answer(client, session["id"], body)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_request"
    assert client.get(f"/v1/interview/{session['id']}", headers=ASHA).json() == session


@pytest.mark.parametrize(
    ("body", "code"),
    [
        ({"answer": "   ", "position": 0}, "answer_empty"),
        ({"answer": "a" * 20_001, "position": 0}, "answer_too_long"),
    ],
)
def test_answer_rejected_by_the_domain(client: TestClient, body: dict[str, Any], code: str) -> None:
    session = start(client)
    r = answer(client, session["id"], body)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == code
    assert client.get(f"/v1/interview/{session['id']}", headers=ASHA).json() == session


def test_answer_to_a_turn_already_answered(client: TestClient) -> None:
    session = start(client)
    answered(client, session["id"], SQL_GAP, position=0)
    for position in (0, 5):
        r = answer(client, session["id"], {"answer": "again", "position": position})
        assert r.status_code == 409
        assert r.json()["error"]["code"] == "turn_answered"
    after = client.get(f"/v1/interview/{session['id']}", headers=ASHA).json()
    assert [t["answer"] for t in after["turns"]] == [SQL_GAP, None]


def test_concurrent_answers_to_the_same_turn(client: TestClient, engine: Engine) -> None:
    session = start(client)
    barrier = threading.Barrier(2)
    statuses: list[int] = []

    def call(text_: str) -> None:
        barrier.wait()
        statuses.append(answer(client, session["id"], {"answer": text_, "position": 0}).status_code)

    threads = [threading.Thread(target=call, args=(t,)) for t in (SQL_GAP, DETAILED)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(statuses) == [200, 409]
    with engine.connect() as connection:
        rows = connection.execute(
            text("select position, answer is not null from interview_turns order by position")
        ).all()
    assert [tuple(row) for row in rows] == [(0, True), (1, False)]


def test_voice_metrics(client: TestClient) -> None:
    session = start(client, mode="voice")
    assert session["mode"] == "voice"
    session = answered(client, session["id"], SQL_GAP, deliveryMetrics=VOICE)
    turn = session["turns"][0]
    assert turn["deliveryMetrics"] == {
        "wordsPerMinute": 132.0,
        "pauseRatio": 0.22,
        "fillerWords": 1,
        "volumeVariation": 0.2,
        "pitchRange": 80.0,
    }
    assert turn["delivery"]["method"] == "rule_based"
    assert set(turn["delivery"]) == {"score", "note", "improvements", "method"}
    assert 1 <= turn["delivery"]["score"] <= 5
    # A voice answer may come without metrics, e.g. when typed.
    session = answered(client, session["id"], SQL_GAP + " I would check again.")
    assert session["turns"][1]["deliveryMetrics"] is None
    assert session["turns"][1]["delivery"] is None


def test_an_interview_started_in_writing_can_go_on_out_loud(client: TestClient) -> None:
    session = start(client, mode="text")
    assert answered(client, session["id"], SQL_GAP)["mode"] == "text"
    spoken = answered(client, session["id"], SQL_GAP + " I would check again.", deliveryMetrics=VOICE)
    assert spoken["mode"] == "voice"
    assert spoken["turns"][1]["deliveryMetrics"]["wordsPerMinute"] == 132.0
    assert client.get(f"/v1/interview/{session['id']}", headers=ASHA).json()["mode"] == "voice"


VALID_REST = '"pauseRatio": 0.2, "volumeVariation": 0.2, "pitchRange": 80'


@pytest.mark.parametrize(
    "raw",
    [
        '"wordsPerMinute": NaN, "fillerWords": 1',
        '"wordsPerMinute": Infinity, "fillerWords": 1',
        '"wordsPerMinute": 132, "fillerWords": true',
        '"wordsPerMinute": "132", "fillerWords": 1',
        '"wordsPerMinute": 900, "fillerWords": 1',
        '"wordsPerMinute": 132, "fillerWords": 1.5',
        '"wordsPerMinute": 132',
    ],
    ids=["nan", "infinity", "bool", "string", "out-of-range", "fractional-fillers", "missing-key"],
)
def test_invalid_voice_metrics(client: TestClient, raw: str) -> None:
    # Raw JSON: NaN and Infinity are not standard JSON, so json= cannot send them.
    session = start(client, mode="voice")
    r = client.post(
        f"/v1/interview/{session['id']}/answer",
        content='{"answer": "short", "position": 0, "deliveryMetrics": {' + raw + ", " + VALID_REST + "}}",
        headers={**ASHA, "Content-Type": "application/json"},
    )
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_delivery_metrics"
    after = client.get(f"/v1/interview/{session['id']}", headers=ASHA).json()
    assert after["turns"][0]["answer"] is None


def test_weak_areas_carry_into_the_next_session_for_the_role(client: TestClient) -> None:
    first = start(client)
    past_introduction(client, first["id"])
    answered(client, first["id"], "short")
    # An open session's weak areas do not carry yet.
    assert start(client)["carriedWeakAreas"] == []
    assert end(client, first["id"])["feedback"]["weakAreas"] == ["introduction", "sql"]

    second = start(client, role="data analyst intern")
    assert second["roleKey"] == "data_analyst"
    assert second["carriedWeakAreas"] == ["introduction", "sql"]
    assert past_introduction(client, second["id"])["currentQuestion"]["topic"] == "sql"
    assert start(client, role="HR")["carriedWeakAreas"] == []
    assert start(client, headers=BEN)["carriedWeakAreas"] == []

    # The newest ended session comes first.
    answered(client, second["id"], DETAILED)
    for _ in range(3):
        session = answered(client, second["id"], TRADE_OFF)
    assert session["currentQuestion"]["topic"] == "data quality"
    answered(client, second["id"], "short")
    ended = end(client, second["id"])
    assert ended["feedback"]["weakAreas"] == ["introduction", "data quality"]
    assert ended["feedback"]["carriedWeakAreas"] == ["introduction", "sql"]
    assert start(client)["carriedWeakAreas"] == ["introduction", "data quality", "sql"]


def test_a_new_interview_asks_what_this_person_has_not_had_yet(client: TestClient) -> None:
    bank = [q.text for q in role_questions("data_analyst")]
    first = start(client)
    past_introduction(client, first["id"])
    answered(client, first["id"], "short")

    # An open interview counts too, and only this person's own.
    second = past_introduction(client, start(client)["id"])
    assert second["currentQuestion"]["question"] == bank[1]
    other = past_introduction(client, start(client, role="Backend Developer")["id"])
    assert other["currentQuestion"]["question"] == role_questions("backend_developer")[0].text


def test_start_with_a_resume(client: TestClient, engine: Engine) -> None:
    resume_id = create_resume(client, ASHA)
    r = client.post(
        "/v1/interview/mock",
        json={"targetRole": "Data Analyst", "mode": "text", "resumeId": resume_id},
        headers=ASHA,
    )
    assert r.status_code == 201, r.text
    with engine.connect() as connection:
        stored = connection.execute(
            text("select resume_id from interview_sessions where id = :id"), {"id": r.json()["id"]}
        ).scalar_one()
    assert str(stored) == resume_id


def test_start_with_someone_elses_resume(client: TestClient) -> None:
    resume_id = create_resume(client, ASHA)
    for rid in (resume_id, str(uuid.uuid4())):
        r = client.post(
            "/v1/interview/mock",
            json={"targetRole": "Data Analyst", "mode": "text", "resumeId": rid},
            headers=BEN,
        )
        assert r.status_code == 404
        assert r.json() == {"error": {"code": "not_found", "message": "Resume not found."}}
    assert client.get("/v1/interview", headers=BEN).json() == []


@pytest.mark.parametrize("role", ["Astronaut", "", "   "])
def test_unknown_role(client: TestClient, role: str) -> None:
    r = client.post("/v1/interview/mock", json={"targetRole": role, "mode": "text"}, headers=ASHA)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "role_unknown"


@pytest.mark.parametrize(
    "body",
    [
        {"targetRole": "Data Analyst", "mode": "video"},
        {"targetRole": "Data Analyst"},
        {"mode": "text"},
        {"targetRole": "Data Analyst", "mode": "text", "resumeId": "not-a-uuid"},
    ],
    ids=["bad-mode", "missing-mode", "missing-role", "malformed-resume"],
)
def test_invalid_start_body(client: TestClient, body: dict[str, Any]) -> None:
    r = client.post("/v1/interview/mock", json=body, headers=ASHA)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_request"


def test_list_newest_first(client: TestClient) -> None:
    assert client.get("/v1/interview", headers=ASHA).json() == []
    first = start(client)
    answered(client, first["id"], "short")
    answered(client, first["id"], "short")
    end(client, first["id"])
    second = start(client, role="HR", mode="voice")
    r = client.get("/v1/interview", headers=ASHA)
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    items = r.json()
    assert [{k: v for k, v in i.items() if k != "createdAt"} for i in items] == [
        {"id": second["id"], "role": "HR", "mode": "voice", "ended": False, "averageScore": None},
        {"id": first["id"], "role": "Data Analyst", "mode": "text", "ended": True, "averageScore": 1.0},
    ]
    assert items[0]["createdAt"] > items[1]["createdAt"]


INTERVIEW_ROUTES = [
    ("get", "/v1/interview/{id}", None),
    ("post", "/v1/interview/{id}/answer", {"answer": SQL_GAP, "position": 0}),
    ("post", "/v1/interview/{id}/end", None),
]


def test_other_users_get_404(client: TestClient) -> None:
    mine = start(client)["id"]
    for interview_id in (mine, str(uuid.uuid4())):
        for method, path, body in INTERVIEW_ROUTES:
            r = client.request(method, path.format(id=interview_id), json=body, headers=BEN)
            assert r.status_code == 404, (method, path)
            assert r.headers["cache-control"] == "no-store"
            assert r.json() == {"error": {"code": "not_found", "message": "Interview not found."}}
    assert client.get("/v1/interview", headers=BEN).json() == []
    after = client.get(f"/v1/interview/{mine}", headers=ASHA).json()
    assert after["ended"] is False
    assert after["turns"][0]["answer"] is None


def test_guests_need_an_account(client: TestClient) -> None:
    interview_id = start(client)["id"]
    calls = [
        ("post", "/v1/interview/mock", {"targetRole": "Data Analyst", "mode": "text"}),
        ("get", "/v1/interview", None),
        *INTERVIEW_ROUTES,
    ]
    for method, path, body in calls:
        r = client.request(method, path.format(id=interview_id), json=body, headers=GUEST)
        assert r.status_code == 403, (method, path)
        assert r.json() == {
            "error": {"code": "account_required", "message": "Create an account to use this."}
        }


def test_sign_in_required(client: TestClient) -> None:
    calls = [
        ("post", "/v1/interview/mock", {"targetRole": "Data Analyst", "mode": "text"}),
        ("get", "/v1/interview", None),
    ]
    for method, path, body in [*calls, *INTERVIEW_ROUTES]:
        r = client.request(method, path.format(id=uuid.uuid4()), json=body)
        assert r.status_code == 401, (method, path)


@pytest.mark.parametrize("path", ["/v1/interview/not-a-uuid", "/v1/interview/not-a-uuid/end"])
def test_malformed_id(client: TestClient, path: str) -> None:
    method = "get" if path.endswith("uuid") else "post"
    r = client.request(method, path, headers=ASHA)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_request"


def test_openapi_is_camel_case(client: TestClient) -> None:
    spec = client.get("/openapi.json").json()
    schemas = spec["components"]["schemas"]
    assert set(schemas["StartInterview"]["properties"]) == {
        "targetRole",
        "mode",
        "resumeId",
        "jobId",
        "targetId",
    }
    assert set(schemas["AnswerInterview"]["properties"]) == {"answer", "deliveryMetrics", "position"}
    assert schemas["AnswerInterview"]["required"] == ["answer", "position"]
    assert set(schemas["InterviewSession"]["properties"]) == {
        "id",
        "role",
        "roleKey",
        "mode",
        "coachMode",
        "carriedWeakAreas",
        "ended",
        "questionCount",
        "turns",
        "currentQuestion",
    }
    assert set(schemas["InterviewTurn"]["properties"]) == {
        "position",
        "question",
        "topic",
        "isFollowUp",
        "why",
        "answer",
        "review",
        "deliveryMetrics",
        "delivery",
    }
    assert set(schemas["InterviewQuestion"]["properties"]) == {
        "position",
        "question",
        "topic",
        "isFollowUp",
        "why",
    }
    assert set(schemas["AnswerReview"]["properties"]) == {
        "score",
        "reasons",
        "feedback",
        "strengths",
        "improvements",
        "followUp",
    }
    assert set(schemas["DeliveryMetrics"]["properties"]) == {
        "wordsPerMinute",
        "pauseRatio",
        "fillerWords",
        "volumeVariation",
        "pitchRange",
    }
    assert set(schemas["DeliveryEstimate"]["properties"]) == {"score", "note", "improvements", "method"}
    assert set(schemas["InterviewEnd"]["properties"]) == {"session", "feedback"}
    assert set(schemas["InterviewFeedback"]["properties"]) == {
        "summary",
        "averageScore",
        "weakAreas",
        "strengths",
        "improvements",
        "reviews",
        "coachMode",
        "carriedWeakAreas",
    }
    assert set(schemas["InterviewListItem"]["properties"]) == {
        "id",
        "role",
        "mode",
        "ended",
        "createdAt",
        "averageScore",
    }
    paths = spec["paths"]
    assert "201" in paths["/v1/interview/mock"]["post"]["responses"]
    for path, method in [
        ("/v1/interview", "get"),
        ("/v1/interview/{interview_id}", "get"),
        ("/v1/interview/{interview_id}/answer", "post"),
        ("/v1/interview/{interview_id}/end", "post"),
    ]:
        assert "schema" in paths[path][method]["responses"]["200"]["content"]["application/json"]


POSTING = "Requirements\n- Strong SQL\n- Tableau\n- Investigate unusual payment patterns with the risk team\n"


def create_target(client: TestClient, headers: dict[str, str], title: str = "Fraud Analytics Intern") -> str:
    body = {"title": title, "organization": "Zeta Pay", "rawText": POSTING}
    r = client.post("/v1/targets", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return str(r.json()["id"])


def start_for(client: TestClient, headers: dict[str, str] = ASHA, **body: Any) -> Any:
    return client.post(
        "/v1/interview/mock", json={"targetRole": "Data Analyst", "mode": "text", **body}, headers=headers
    )


def test_an_interview_for_a_pasted_job_asks_about_that_job(client: TestClient) -> None:
    r = start_for(client, targetId=create_target(client, ASHA))
    assert r.status_code == 201, r.text
    session = r.json()
    assert (session["role"], session["roleKey"]) == ("Fraud Analytics Intern", "data_analyst")
    while session["currentQuestion"]:
        session = answered(client, session["id"], "short")
    whys = [t["why"] for t in session["turns"] if not t["isFollowUp"]]
    assert whys[0] is None and whys[1] == "The job lists SQL." and whys[2]
    again = client.get(f"/v1/interview/{session['id']}", headers=ASHA).json()
    assert again == session, "kept with the interview"


def test_an_interview_for_a_listed_job(client: TestClient, engine: Engine) -> None:
    with engine.connect() as connection:
        job_id, title = connection.execute(
            text("select id, title from jobs order by source_id limit 1")
        ).one()
    session = start_for(client, jobId=str(job_id)).json()
    assert session["role"] == title
    session = past_introduction(client, session["id"])
    assert session["currentQuestion"]["why"].startswith("The job lists ")


def test_a_job_with_no_question_bank_can_still_be_practised(client: TestClient) -> None:
    target = create_target(client, ASHA, "Product Design Intern")
    session = start_for(client, targetRole="Product Design Intern", targetId=target).json()
    assert (session["role"], session["roleKey"]) == ("Product Design Intern", "general")


def test_jobs_are_checked(client: TestClient) -> None:
    target = create_target(client, ASHA)
    assert start_for(client, BEN, targetId=target).status_code == 404, "someone else's"
    assert start_for(client, jobId=str(uuid.uuid4())).status_code == 404
    assert start_for(client, jobId=str(uuid.uuid4()), targetId=target).status_code == 422, "one job at a time"


def test_the_model_writes_the_questions_when_it_can(migrated_url: str, engine: Engine) -> None:
    app = create_app(make_settings(migrated_url))
    questions = [
        {
            "question": f"How would you look into payment pattern {n}?",
            "topic": "fraud",
            "source": "job",
            "basis": "unusual payment patterns",
            "followUp": "And then?",
        }
        for n in range(3)
    ]
    down = LLMUnavailable("down")
    fake = FakeLLM([{"questions": questions}, *[down] * 20])
    app.dependency_overrides[get_resume_llm] = lambda: fake
    client = TestClient(app)
    target = create_target(TestClient(create_app(make_settings(migrated_url))), ASHA)  # with no model
    session = start_for(client, targetId=target).json()
    assert session["coachMode"] == "mixed"
    session = past_introduction(client, session["id"])
    assert session["currentQuestion"]["question"] == "How would you look into payment pattern 0?"
    assert session["currentQuestion"]["why"] == "The posting says “unusual payment patterns”."
    fallback = start_for(client, targetId=target).json()
    assert fallback["coachMode"] == "deterministic_fallback"
    with engine.connect() as connection:
        used = connection.execute(
            text("select count(*) from llm_calls where purpose = 'interview_questions'")
        )
        assert used.scalar_one() == 2


def test_a_person_can_delete_their_own_interview_for_good(client: TestClient, engine: Engine) -> None:
    gone, kept = start(client)["id"], start(client)["id"]
    answered(client, gone, SQL_GAP)
    client.post(f"/v1/interview/{gone}/end", headers=ASHA)
    assert client.delete(f"/v1/interview/{gone}", headers=BEN).status_code == 404
    assert client.delete(f"/v1/interview/{gone}", headers=GUEST).status_code == 403
    r = client.delete(f"/v1/interview/{gone}", headers=ASHA)
    assert r.status_code == 204 and r.content == b""
    assert client.get(f"/v1/interview/{gone}", headers=ASHA).status_code == 404
    assert client.delete(f"/v1/interview/{gone}", headers=ASHA).status_code == 404
    assert [s["id"] for s in client.get("/v1/interview", headers=ASHA).json()] == [kept]
    with engine.connect() as connection:
        left = text("select count(*) from interview_turns where session_id = :id")
        assert connection.execute(left, {"id": gone}).scalar_one() == 0
    assert start(client)["carriedWeakAreas"] == [], "a deleted weak spot does not come back"


def test_the_next_question_is_written_from_the_answer(migrated_url: str, engine: Engine) -> None:
    app = create_app(make_settings(migrated_url))
    written = {"basis": "sales dashboard", "question": "Who used that dashboard, and for what?"}
    fake = FakeLLM([written])
    app.dependency_overrides[get_resume_llm] = lambda: None
    app.dependency_overrides[get_follow_up_llm] = lambda: fake
    client = TestClient(app)
    session = start(client)
    assert session["coachMode"] == "deterministic_fallback"
    session = answered(client, session["id"], INTRO)
    assert session["currentQuestion"]["question"] == written["question"]
    assert session["currentQuestion"]["isFollowUp"] is True
    assert session["coachMode"] == "mixed"
    asked = len(fake.prompts)
    assert answer(client, session["id"], {"answer": " ", "position": 1}).status_code == 422
    assert answer(client, session["id"], {"answer": "late", "position": 0}).status_code == 409
    assert len(fake.prompts) == asked, "nothing is asked of the model for an answer that is refused"
    session = answered(client, session["id"], INTRO)  # the model is down: the rules write one
    assert session["currentQuestion"]["isFollowUp"] is True
    asked = len(fake.prompts)
    assert answered(client, session["id"], INTRO)["currentQuestion"]["isFollowUp"] is False
    assert len(fake.prompts) == asked, "a new subject needs no model"
    with engine.connect() as connection:
        used = connection.execute(
            text("select count(*) from llm_calls where purpose = 'interview_follow_up'")
        )
        assert used.scalar_one() == 2


def test_past_the_daily_share_the_rules_write_the_follow_ups(
    migrated_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(llm_calls, "FOLLOW_UPS_PER_DAY", 0)
    app = create_app(make_settings(migrated_url))
    fake = FakeLLM([])
    app.dependency_overrides[get_resume_llm] = lambda: None
    app.dependency_overrides[get_follow_up_llm] = lambda: fake
    client = TestClient(app)
    session = start(client)
    asked = len(fake.prompts)
    assert answered(client, session["id"], INTRO)["currentQuestion"]["isFollowUp"] is True
    assert len(fake.prompts) == asked


def test_it_ends_by_itself_after_ten_answers(client: TestClient) -> None:
    session = start(client)
    for _ in range(10):
        session = answered(client, session["id"], INTRO)
    assert session["ended"] is True and session["currentQuestion"] is None
    assert len(session["turns"]) == session["questionCount"] == 10
    assert client.get("/v1/interview", headers=ASHA).json()[0]["ended"] is True
    r = answer(client, session["id"], {"answer": "one more", "position": 10})
    assert r.json()["error"]["code"] == "interview_ended"
    assert len(end(client, session["id"])["feedback"]["reviews"]) == 10
