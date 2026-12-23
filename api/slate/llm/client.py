"""The one LLM interface. Every failure raises LLMUnavailable so callers fall back to deterministic code."""

import http.client
import json
import urllib.request
from collections.abc import Iterable
from typing import Protocol

from slate.settings import Settings

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
TIMEOUT_SECONDS = 15.0
MAX_RESPONSE_BYTES = 1_000_000


class LLMUnavailable(Exception):
    """No key, timeout, HTTP error or unusable reply. Never carries the API key."""


class LLMTimeout(LLMUnavailable):
    """The model did not answer in time. Retrying would only double the wait."""


class LLMClient(Protocol):
    def generate_json(self, prompt: str) -> dict[str, object]: ...


class FakeLLM:
    """Scripted replies for tests: each item is returned, or raised if it is an LLMUnavailable."""

    def __init__(self, script: Iterable[dict[str, object] | LLMUnavailable]) -> None:
        self.script = list(script)
        self.prompts: list[str] = []

    def generate_json(self, prompt: str) -> dict[str, object]:
        self.prompts.append(prompt)
        if not self.script:
            raise LLMUnavailable("FakeLLM has no scripted reply left")
        reply = self.script.pop(0)
        if isinstance(reply, LLMUnavailable):
            raise reply
        return reply


class GeminiClient:
    """Gemini generateContent over stdlib urllib. The key goes in a header, never the URL."""

    def __init__(self, api_key: str, model: str, timeout: float = TIMEOUT_SECONDS) -> None:
        self._api_key = api_key
        self.model = model
        self.timeout = timeout

    def generate_json(self, prompt: str) -> dict[str, object]:
        if not self._api_key:
            raise LLMUnavailable("GEMINI_API_KEY is not set")
        body = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json"},
        }
        request = urllib.request.Request(
            GEMINI_URL.format(model=self.model),
            data=json.dumps(body).encode(),
            headers={"content-type": "application/json", "x-goog-api-key": self._api_key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                raw = response.read(MAX_RESPONSE_BYTES + 1)
            if len(raw) > MAX_RESPONSE_BYTES:
                raise LLMUnavailable("Gemini reply was too large")
            data = json.loads(raw)
            reply = json.loads(data["candidates"][0]["content"]["parts"][0]["text"])
        except (OSError, http.client.HTTPException) as exc:
            if isinstance(exc, TimeoutError) or isinstance(getattr(exc, "reason", None), TimeoutError):
                raise LLMTimeout("Gemini did not answer in time") from None
            raise LLMUnavailable(f"Gemini request failed: {exc}") from None
        except (ValueError, LookupError, TypeError, RecursionError):
            raise LLMUnavailable("Gemini reply was not usable JSON") from None
        if not isinstance(reply, dict):
            raise LLMUnavailable("Gemini reply was not a JSON object")
        return reply


def make_llm_client(
    settings: Settings, model: str | None = None, timeout: float = TIMEOUT_SECONDS
) -> LLMClient | None:
    key = settings.gemini_api_key.get_secret_value() if settings.gemini_api_key else ""
    if not key:
        return None
    return GeminiClient(api_key=key, model=model or settings.gemini_model, timeout=timeout)
