"""Deterministic mock-interview coach: role banks, rubric scoring, follow-ups and feedback.

Pure functions over frozen dataclasses. Session state is plain data so the persistence
layer can store one row per session and one row per turn.
"""

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

_DATA = json.loads((Path(__file__).parent / "data" / "interview_questions.json").read_text("utf-8"))
_ROLE_MODIFIERS = set("intern internship junior senior trainee graduate fresher entry level".split())


class InterviewError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class Question:
    text: str
    topic: str


def _questions(raw: list[dict[str, Any]]) -> tuple[Question, ...]:
    return tuple(Question(text=item["text"], topic=item["topic"]) for item in raw)


_ROLE_BANKS = {key: _questions(role["questions"]) for key, role in _DATA["roles"].items()}
_ALIASES: dict[str, str] = {alias: key for key, role in _DATA["roles"].items() for alias in role["aliases"]}


def _words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def resolve_role(target_role: str) -> str:
    """Map a free-text target role to a role key, ignoring seniority words like "intern"."""
    words = [w for w in _words(target_role) if w not in _ROLE_MODIFIERS]
    key = _ALIASES.get(" ".join(words))
    if key is None:
        raise InterviewError("role_unknown", "There is no interview question bank for this role yet.")
    return key


def role_questions(role_key: str) -> tuple[Question, ...]:
    return _ROLE_BANKS[role_key]
