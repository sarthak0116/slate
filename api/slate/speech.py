"""Chalk's natural voice, made by ElevenLabs. Optional: without it the browser reads with its own voice."""

import http.client
import json
import re
import urllib.request
from typing import Protocol

from slate.settings import Settings

URL = "https://api.elevenlabs.io/v1/text-to-speech/{voice}?output_format=mp3_44100_128"
TIMEOUT = 15.0
MAX_SOUND_BYTES = 5_000_000


class SpeechUnavailable(Exception):
    """No credits left, a refusal, a timeout or no answer. Never carries the API key."""


class Speaker(Protocol):
    voices: list[str]  # by name, the first one used until a person picks another

    def speak(self, words: str, voice: str) -> bytes: ...


class FakeSpeaker:
    """For tests: keeps what it was asked to say."""

    def __init__(self, fails: bool = False) -> None:
        self.fails = fails
        self.voices = ["Asha", "Ravi"]
        self.said: list[str] = []
        self.voices_used: list[str] = []

    def speak(self, words: str, voice: str) -> bytes:
        if self.fails:
            raise SpeechUnavailable("FakeSpeaker fails")
        self.said.append(words)
        self.voices_used.append(voice)
        return b"sound"


class ElevenLabsSpeaker:
    def __init__(self, api_key: str, voice_ids: dict[str, str], model: str) -> None:
        self._api_key = api_key
        self._voice_ids = voice_ids
        self.voices = list(voice_ids)
        self.model = model

    def speak(self, words: str, voice: str) -> bytes:
        """MP3 sound of the words."""
        request = urllib.request.Request(
            URL.format(voice=self._voice_ids[voice]),
            data=json.dumps({"text": words, "model_id": self.model}).encode(),
            headers={"content-type": "application/json", "xi-api-key": self._api_key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                sound: bytes = response.read(MAX_SOUND_BYTES + 1)
        except (OSError, http.client.HTTPException) as exc:
            status = getattr(exc, "code", type(exc).__name__)
            raise SpeechUnavailable(f"ElevenLabs request failed: {status}") from None
        if not sound or len(sound) > MAX_SOUND_BYTES:
            raise SpeechUnavailable("ElevenLabs sent no usable sound")
        return sound


def make_speaker(settings: Settings) -> Speaker | None:
    """None unless both a key and a voice are set."""
    key = settings.elevenlabs_api_key
    voice_ids = {}
    for entry in settings.elevenlabs_voices.split(","):
        name, _, voice_id = (part.strip() for part in entry.rpartition(":"))
        if re.fullmatch(r"[A-Za-z0-9]+", voice_id):
            voice_ids[name or "Natural"] = voice_id
    if key is None or not key.get_secret_value() or not voice_ids:
        return None
    return ElevenLabsSpeaker(key.get_secret_value(), voice_ids, settings.elevenlabs_model)
