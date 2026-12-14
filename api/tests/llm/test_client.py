import io
import json
import urllib.error
import urllib.request
from typing import Any
from uuid import uuid4

import pytest

from slate.llm.client import FakeLLM, GeminiClient, LLMTimeout, LLMUnavailable, make_llm_client
from slate.settings import Settings

FAKE_KEY = "test-key-not-real"


def settings(**values: Any) -> Settings:
    return Settings(
        _env_file=None, database_url="postgresql+psycopg:///x", slate_dev_namespace=uuid4(), **values
    )


def gemini_reply(text: str) -> io.BytesIO:
    body = {"candidates": [{"content": {"parts": [{"text": text}], "role": "model"}}]}
    return io.BytesIO(json.dumps(body).encode())


class Recorder:
    def __init__(self, result: object) -> None:
        self.result = result
        self.calls: list[tuple[urllib.request.Request, float]] = []

    def __call__(self, request: urllib.request.Request, timeout: float) -> object:
        self.calls.append((request, timeout))
        if isinstance(self.result, BaseException):
            raise self.result
        return self.result


def test_fake_llm_replays_script_and_records_prompts() -> None:
    fake = FakeLLM([{"a": 1}, LLMUnavailable("down"), {"b": 2}])
    assert fake.generate_json("p1") == {"a": 1}
    with pytest.raises(LLMUnavailable):
        fake.generate_json("p2")
    assert fake.generate_json("p3") == {"b": 2}
    assert fake.prompts == ["p1", "p2", "p3"]


def test_fake_llm_out_of_script_is_unavailable() -> None:
    fake = FakeLLM([])
    with pytest.raises(LLMUnavailable):
        fake.generate_json("p")


def test_gemini_request_shape(monkeypatch: pytest.MonkeyPatch) -> None:
    recorder = Recorder(gemini_reply('{"resume": "Asha [S1]"}'))
    monkeypatch.setattr(urllib.request, "urlopen", recorder)
    client = GeminiClient(api_key=FAKE_KEY, model="gemini-test-flash")

    assert client.generate_json("hello") == {"resume": "Asha [S1]"}

    (request, timeout), *rest = recorder.calls
    assert rest == []
    assert request.full_url == (
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-test-flash:generateContent"
    )
    assert FAKE_KEY not in request.full_url
    assert request.get_method() == "POST"
    assert request.get_header("X-goog-api-key") == FAKE_KEY
    assert request.get_header("Content-type") == "application/json"
    assert isinstance(request.data, bytes)
    assert json.loads(request.data) == {
        "contents": [{"parts": [{"text": "hello"}]}],
        "generationConfig": {"responseMimeType": "application/json"},
    }
    assert 0 < timeout <= 20


def test_gemini_without_key_is_unavailable_and_sends_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    recorder = Recorder(gemini_reply("{}"))
    monkeypatch.setattr(urllib.request, "urlopen", recorder)
    with pytest.raises(LLMUnavailable):
        GeminiClient(api_key="", model="m").generate_json("hello")
    assert recorder.calls == []


@pytest.mark.parametrize(
    "result",
    [
        urllib.error.HTTPError("u", 429, "Too Many Requests", None, io.BytesIO(b"{}")),  # type: ignore[arg-type]
        urllib.error.URLError("connection refused"),
        TimeoutError("timed out"),
        io.BytesIO(b"not json"),
        io.BytesIO(b'{"candidates": []}'),
        io.BytesIO(b'{"promptFeedback": {"blockReason": "SAFETY"}}'),
        gemini_reply("not json"),
        gemini_reply("[1, 2]"),
        gemini_reply("[" * 100_000),
        gemini_reply('{"resume": "' + "a" * 1_100_000 + '"}'),
    ],
    ids=["http", "network", "timeout", "body", "no-candidates", "blocked", "text", "array", "deep", "huge"],
)
def test_gemini_failures_are_unavailable(monkeypatch: pytest.MonkeyPatch, result: object) -> None:
    monkeypatch.setattr(urllib.request, "urlopen", Recorder(result))
    with pytest.raises(LLMUnavailable) as caught:
        GeminiClient(api_key=FAKE_KEY, model="m").generate_json("hello")
    assert FAKE_KEY not in str(caught.value)


def test_no_key_means_no_client() -> None:
    assert make_llm_client(settings()) is None
    assert make_llm_client(settings(gemini_api_key="")) is None


def test_key_makes_gemini_client() -> None:
    client = make_llm_client(settings(gemini_api_key=FAKE_KEY, gemini_model="gemini-test-flash"))
    assert isinstance(client, GeminiClient)
    assert client.model == "gemini-test-flash"


def test_default_model_is_flash() -> None:
    assert "flash" in settings().gemini_model


def test_a_timeout_is_marked_as_one(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(urllib.request, "urlopen", Recorder(TimeoutError("timed out")))
    with pytest.raises(LLMTimeout):
        GeminiClient(api_key=FAKE_KEY, model="m").generate_json("hello")


def test_resume_model_has_its_own_setting() -> None:
    assert settings().gemini_resume_model == "gemini-3.5-flash-lite"
