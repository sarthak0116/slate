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


_STOP = set(
    "what how why when where which who would could should your you the and for with from that this "
    "have had was were are been being tell describe about time think most important part also all any "
    "each every same first more very just some their them then than they there into only such these "
    "those does did done will can not but its our".split()
)
_ACTION = set(
    "built build analysed analyse analyzed analyze tested test checked check measured measure compared "
    "compare decided decide implemented implement investigated investigate validated validate created "
    "create designed design prioritised prioritise prioritized prioritize resolved resolve documented "
    "document reviewed review used use identified identify presented present reduced reduce improved "
    "improve increased increase delivered deliver chose choose".split()
)
_EVIDENCE = set(
    "result results because therefore reduced increased improved accuracy precision recall percent "
    "users minutes hours days revenue cost feedback metric measured".split()
)
_GENERAL_FOCUS = (
    "State the role-specific method or decision, explain why you chose it, and give evidence "
    "(a metric, comparison, test result or concrete outcome) that supports the result."
)
_FOLLOW_UPS = {
    "action": "What exactly would you do about it, step by step?",
    "evidence": "What result would show your approach worked, and how would you check it?",
    "detail": "Why did you choose that approach, and what trade-off did you accept?",
}


@dataclass(frozen=True)
class AnswerReview:
    score: int
    reasons: tuple[str, ...]
    feedback: str
    strengths: tuple[str, ...]
    improvements: tuple[str, ...]
    follow_up: str | None


def _focus(role_key: str, question: str) -> str:
    if role_key != "human_resources":
        return _GENERAL_FOCUS
    q = question.lower()
    if any(term in q for term in ("confidential", "sensitive", "complaint", "unfair treatment")):
        return (
            "Address confidentiality limits, objective fact-finding, restricted information sharing, "
            "documentation and appropriate escalation."
        )
    if any(term in q for term in ("hiring", "recruit", "candidate", "vacancy", "interview")):
        return (
            "Specify job-related selection criteria, agreement with the hiring manager, structured "
            "evaluation and consistent documentation."
        )
    return (
        "Identify the relevant HR policy, the people you would consult, the facts you would document "
        "and the follow-up you would own."
    )


def _anchor(answer_words: list[str]) -> str | None:
    """The candidate's most repeated content word, earliest first on ties."""
    content = [w for w in answer_words if len(w) > 2 and w not in _STOP]
    if not content:
        return None
    return max(content, key=lambda w: (content.count(w), -content.index(w)))


def score_answer(role_key: str, question: str, answer: str, allow_follow_up: bool = True) -> AnswerReview:
    """Score 1-4 against a fixed rubric; a rule-based check cannot judge the depth a 5 needs."""
    words = _words(answer)
    answer_terms = set(words)
    question_terms = {w for w in _words(question) if len(w) > 2 and w not in _STOP}
    matched = sorted(question_terms & answer_terms)
    has_action = bool(answer_terms & _ACTION)
    has_evidence = bool(answer_terms & _EVIDENCE) or bool(re.search(r"\b\d+(?:\.\d+)?%?", answer))
    n = len(words)
    focus = _focus(role_key, question)

    reasons = (
        f"Long enough to assess ({n} words)." if n >= 8 else f"Too short to assess ({n} words, 8 needed).",
        f"Addresses the question: uses {', '.join(matched[:4])}."
        if matched
        else "Does not use any key term from the question.",
        "Names a concrete action." if has_action else "Names no concrete action or decision.",
        "Gives evidence or an outcome." if has_evidence else "Gives no evidence or outcome.",
        f"Detailed ({n} words)."
        if n >= 45
        else "Brief: under 45 words, so reasoning and result lack detail.",
    )
    gap: str | None = None
    if n < 8 or not matched:
        score = 1
        feedback = (
            "The answer is too short to assess."
            if n < 8
            else "The answer does not clearly address the key subject of the question."
        )
        improvements = [focus]
    elif not has_action:
        score, gap = 2, "action"
        feedback = (
            "The answer mentions the topic but does not identify a concrete action or decision you took."
        )
        improvements = ["Describe the specific action you took and why it was appropriate.", focus]
    elif not has_evidence:
        score, gap = (2 if n < 35 else 3), "evidence"
        feedback = (
            "The answer identifies an action, but gives no clear evidence or outcome to show it worked."
        )
        improvements = [
            "Add a verifiable outcome, metric, comparison or feedback that shows the result.",
            focus,
        ]
    elif n < 45:
        score, gap = 3, "detail"
        feedback = (
            "The answer has a relevant action and some evidence, but the reasoning or result lacks detail."
        )
        improvements = [
            "Explain the trade-off behind your decision and make the outcome more specific.",
            focus,
        ]
    else:
        score = 4
        feedback = "The answer is relevant and includes an action and supporting evidence."
        improvements = ["Clarify the trade-off you considered and what you would improve next time."]

    strengths = []
    if matched:
        strengths.append("Addressed question terms: " + ", ".join(matched[:4]) + ".")
    if has_action:
        strengths.append("Identified at least one concrete action.")
    if has_evidence:
        strengths.append("Included an outcome or evidence signal.")

    anchor = _anchor(words)
    follow_up = None
    if allow_follow_up and gap is not None and anchor is not None:
        follow_up = f'You mentioned "{anchor}". {_FOLLOW_UPS[gap]}'
    return AnswerReview(score, reasons, feedback, tuple(strengths), tuple(improvements), follow_up)
