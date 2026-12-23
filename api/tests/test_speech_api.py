import urllib.error
import urllib.request
import uuid
from collections.abc import Iterator
from email.message import Message
from io import BytesIO
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import Engine, text

from slate.api.app import create_app
from slate.api.auth import get_speaker
from slate.db import speech_calls
from slate.speech import ElevenLabsSpeaker, FakeSpeaker, SpeechUnavailable, make_speaker
from tests.domain.test_interview_session import SQL_GAP
from tests.test_auth import make_settings
from tests.test_interview_api import answered, start
from tests.test_jobs_api import ASHA, BEN, GUEST


@pytest.fixture(autouse=True)
def clean_users(engine: Engine) -> Iterator[None]:
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from users"))


@pytest.fixture
def speaker() -> FakeSpeaker:
    return FakeSpeaker()


@pytest.fixture
def client(migrated_url: str, speaker: FakeSpeaker) -> TestClient:
    app = create_app(make_settings(migrated_url))
    app.dependency_overrides[get_speaker] = lambda: speaker
    return TestClient(app)


def speak(
    client: TestClient,
    interview: str,
    position: int,
    part: str,
    headers: dict[str, str] = ASHA,
    voice: str = "Asha",
) -> Any:
    body = {"position": position, "part": part, "voice": voice}
    return client.post(f"/v1/interview/{interview}/speech", json=body, headers=headers)


def test_the_question_is_spoken_in_the_words_of_the_interview(
    client: TestClient, speaker: FakeSpeaker
) -> None:
    session = start(client)
    question = session["currentQuestion"]["question"]
    r = speak(client, session["id"], 0, "question")
    assert r.status_code == 200 and r.content == b"sound"
    assert r.headers["content-type"] == "audio/mpeg"
    speak(client, session["id"], 0, "call")
    after = answered(client, session["id"], SQL_GAP)
    review = after["turns"][0]["review"]
    speak(client, session["id"], 0, "review")
    follow_up = after["currentQuestion"]
    speak(client, session["id"], 1, "call")
    assert follow_up["isFollowUp"] is True
    assert speaker.said == [
        question,
        f"Hello, I am Slate. Let us start. {question}",
        f"{review['score']} out of 5. {review['feedback']} Next time: {review['improvements'][0]}",
        follow_up["question"],
    ]


def test_only_what_the_interview_says_can_be_spoken(client: TestClient, speaker: FakeSpeaker) -> None:
    session = start(client)
    assert speak(client, session["id"], 3, "question").status_code == 404
    assert speak(client, session["id"], -1, "question").status_code == 404
    assert speak(client, session["id"], 0, "review").status_code == 404  # not answered yet
    assert speak(client, session["id"], 0, "anything").status_code == 422
    assert speak(client, session["id"], 0, "question", BEN).status_code == 404
    assert speak(client, session["id"], 0, "question", GUEST).status_code == 403
    assert speak(client, str(uuid.uuid4()), 0, "question").status_code == 404
    assert speaker.said == []


def test_the_picked_voice_speaks_and_only_one_on_the_list(client: TestClient, speaker: FakeSpeaker) -> None:
    session = start(client)
    assert speak(client, session["id"], 0, "question", voice="Ravi").status_code == 200
    assert speak(client, session["id"], 0, "question", voice="Somebody").status_code == 404
    assert speaker.voices_used == ["Ravi"]


def test_a_person_has_a_daily_share(
    client: TestClient, speaker: FakeSpeaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    session = start(client)
    length = len(session["currentQuestion"]["question"])
    monkeypatch.setattr(speech_calls, "CHARACTERS_PER_DAY", length + 5)
    assert speak(client, session["id"], 0, "question").status_code == 200
    r = speak(client, session["id"], 0, "question")
    assert r.status_code == 503 and r.json()["error"]["code"] == "speech_unavailable"
    assert len(speaker.said) == 1
    other = start(client, BEN)
    assert speak(client, other["id"], 0, "question", BEN).status_code == 200


def test_without_a_voice_or_when_it_fails_the_browser_is_told(migrated_url: str, client: TestClient) -> None:
    assert client.get("/v1/speech", headers=ASHA).json() == {"voices": ["Asha", "Ravi"]}
    session = start(client)
    app = client.app
    app.dependency_overrides[get_speaker] = lambda: FakeSpeaker(fails=True)  # type: ignore[attr-defined]
    assert speak(client, session["id"], 0, "question").json()["error"]["code"] == "speech_unavailable"
    bare = TestClient(create_app(make_settings(migrated_url)))
    assert bare.get("/v1/speech", headers=ASHA).json() == {"voices": []}
    assert speak(bare, session["id"], 0, "question").status_code == 503


def test_a_speaker_needs_both_a_key_and_a_voice(migrated_url: str) -> None:
    settings = make_settings(migrated_url)
    assert make_speaker(settings) is None
    settings.elevenlabs_api_key = SecretStr("sk_test")
    assert make_speaker(settings) is None
    settings.elevenlabs_voices = " Asha: abc123 , Ravi:def456, Broken:../user,"
    speaker = make_speaker(settings)
    assert speaker is not None and speaker.voices == ["Asha", "Ravi"]
    settings.elevenlabs_voices = "abc123"  # an ID with no name
    speaker = make_speaker(settings)
    assert speaker is not None and speaker.voices == ["Natural"]
    settings.elevenlabs_voices = "../user"
    assert make_speaker(settings) is None


def test_elevenlabs_is_asked_for_the_voice_and_never_leaks_the_key(monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[urllib.request.Request] = []

    def answer(request: urllib.request.Request, timeout: float) -> BytesIO:
        asked.append(request)
        return BytesIO(b"mp3")

    monkeypatch.setattr(urllib.request, "urlopen", answer)
    assert ElevenLabsSpeaker("sk_secret", {"Asha": "abc123"}, "eleven_v3").speak("Hello.", "Asha") == b"mp3"
    assert asked[0].full_url.startswith("https://api.elevenlabs.io/v1/text-to-speech/abc123?")
    assert asked[0].data == b'{"text": "Hello.", "model_id": "eleven_v3"}'

    def refuse(request: urllib.request.Request, timeout: float) -> BytesIO:
        raise urllib.error.HTTPError(request.full_url, 401, "sk_secret", Message(), None)

    monkeypatch.setattr(urllib.request, "urlopen", refuse)
    with pytest.raises(SpeechUnavailable) as caught:
        ElevenLabsSpeaker("sk_secret", {"Asha": "abc123"}, "eleven_v3").speak("Hello.", "Asha")
    assert "sk_secret" not in str(caught.value)
