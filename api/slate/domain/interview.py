"""Deterministic mock-interview coach: role banks, rubric scoring, follow-ups and feedback.

Pure functions over frozen dataclasses. Session state is plain data so the persistence
layer can store one row per session and one row per turn.
"""

import json
import math
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

from slate.domain.errors import DomainError
from slate.domain.resume import Education, Experience, ParsedResume

_DATA = json.loads((Path(__file__).parent / "data" / "interview_questions.json").read_text("utf-8"))
_ROLE_MODIFIERS = set("intern internship junior senior trainee graduate fresher entry level".split())


class InterviewError(DomainError):
    pass


@dataclass(frozen=True)
class DeepDive:
    """A harder question on the same topic, asked when the answer uses one of `when`, or always if empty."""

    ask: str
    when: frozenset[str] = frozenset()


@dataclass(frozen=True)
class Question:
    text: str
    topic: str
    deep_dives: tuple[DeepDive, ...] = ()


def _questions(raw: list[dict[str, Any]]) -> tuple[Question, ...]:
    return tuple(
        Question(
            text=item["text"],
            topic=item["topic"],
            deep_dives=tuple(
                DeepDive(d["ask"], frozenset(d.get("when", ()))) for d in item.get("deepDives", ())
            ),
        )
        for item in raw
    )


_ROLE_BANKS = {key: _questions(role["questions"]) for key, role in _DATA["roles"].items()}
_ALIASES: dict[str, str] = {alias: key for key, role in _DATA["roles"].items() for alias in role["aliases"]}
_GENERAL = _questions(_DATA["general"])
_ANGLES: tuple[str, ...] = tuple(_DATA["angles"])
_DEEP_DIVES = {q.text: q.deep_dives for bank in (*_ROLE_BANKS.values(), _GENERAL) for q in bank}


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
# Words that state the reasoning or trade-off behind a decision.
_REASONING = set("because trade tradeoff instead rather alternative alternatives versus".split())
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


def _deep_dive(question: str, answer_terms: set[str]) -> str | None:
    """The first deep dive for this question that fits what the answer said."""
    for dive in _DEEP_DIVES.get(question, ()):
        if not dive.when or dive.when & answer_terms:
            return dive.ask
    return None


def score_answer(role_key: str, question: str, answer: str, allow_follow_up: bool = True) -> AnswerReview:
    """Score 1-5 against a fixed rubric. A 5 needs every criterion at full strength: at least three
    question terms (or all of them), two distinct actions, a measured number and an outcome word, and
    45+ words that state the reasoning or trade-off. It is a word check, not a judgement of depth."""
    words = _words(answer)
    answer_terms = set(words)
    question_terms = {w for w in _words(question) if len(w) > 2 and w not in _STOP}
    matched = sorted(question_terms & answer_terms)
    has_action = bool(answer_terms & _ACTION)
    has_number = bool(re.search(r"\b\d+(?:\.\d+)?%?", answer))
    has_evidence = bool(answer_terms & _EVIDENCE) or has_number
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
    elif (
        len(matched) >= min(3, len(question_terms))
        and len(answer_terms & _ACTION) >= 2
        and has_number
        and bool(answer_terms & _EVIDENCE)
        and bool(answer_terms & _REASONING)
    ):
        score = 5
        feedback = (
            "The answer covers the question, names concrete actions, explains the reasoning and backs "
            "the result with a measured outcome."
        )
        improvements = ["Keep this structure: the decision, why you made it, and the measured result."]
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
    if allow_follow_up and score >= 3 and has_evidence:
        # Backed up with an action and evidence, so there is no gap to point at but detail: go deeper.
        follow_up = _deep_dive(question, answer_terms)
    if allow_follow_up and follow_up is None and gap is not None and anchor is not None:
        follow_up = f'You mentioned "{anchor}". {_FOLLOW_UPS[gap]}'
    return AnswerReview(score, reasons, feedback, tuple(strengths), tuple(improvements), follow_up)


# Inclusive bounds for the numbers the browser computes locally. Raw audio never reaches us.
_METRIC_BOUNDS = {
    "wordsPerMinute": (0.0, 600.0),
    "pauseRatio": (0.0, 1.0),
    "fillerWords": (0.0, 1000.0),
    "volumeVariation": (0.0, 1.0),
    "pitchRange": (0.0, 500.0),
}


@dataclass(frozen=True)
class DeliveryMetrics:
    words_per_minute: float
    pause_ratio: float
    filler_words: int
    volume_variation: float
    pitch_range: float


@dataclass(frozen=True)
class DeliveryEstimate:
    score: int
    note: str
    improvements: tuple[str, ...]
    method: str = "rule_based"


def _invalid_metrics(message: str) -> InterviewError:
    return InterviewError("invalid_delivery_metrics", message)


def parse_delivery_metrics(raw: object) -> DeliveryMetrics:
    if not isinstance(raw, Mapping):
        raise _invalid_metrics("Delivery metrics must be an object.")
    if set(raw) != set(_METRIC_BOUNDS):
        raise _invalid_metrics(
            "Delivery metrics must have exactly these keys: " + ", ".join(_METRIC_BOUNDS) + "."
        )
    values: dict[str, float] = {}
    for key, (low, high) in _METRIC_BOUNDS.items():
        value = raw[key]
        # Ints are always finite; math.isfinite would overflow on a huge one.
        if isinstance(value, bool) or not isinstance(value, int | float):
            raise _invalid_metrics(f"Delivery metric {key} must be a finite number.")
        if isinstance(value, float) and not math.isfinite(value):
            raise _invalid_metrics(f"Delivery metric {key} must be a finite number.")
        if not low <= value <= high:
            raise _invalid_metrics(f"Delivery metric {key} must be between {low:g} and {high:g}.")
        values[key] = float(value)
    if not values["fillerWords"].is_integer():
        raise _invalid_metrics("Delivery metric fillerWords must be a whole number.")
    return DeliveryMetrics(
        words_per_minute=values["wordsPerMinute"],
        pause_ratio=values["pauseRatio"],
        filler_words=int(values["fillerWords"]),
        volume_variation=values["volumeVariation"],
        pitch_range=values["pitchRange"],
    )


def estimate_delivery(metrics: DeliveryMetrics, answer_words: int) -> DeliveryEstimate:
    """Score pace, pauses and filler words only. Volume and pitch are stored but not judged."""
    wpm = metrics.words_per_minute
    filler_heavy = metrics.filler_words / max(1, answer_words) > 0.06
    score = 3
    if 100 <= wpm <= 170:
        score += 1
    elif wpm < 70 or wpm > 210:
        score -= 1
    if filler_heavy:
        score -= 1
    if metrics.pause_ratio > 0.55 or metrics.pause_ratio < 0.03:
        score -= 1
    return DeliveryEstimate(
        score=max(1, min(5, score)),
        note=(
            "Rule-based estimate from pace, pauses and filler-word frequency. Treat it as coaching "
            "guidance, not a personality or confidence assessment."
        ),
        improvements=(
            "Maintain this speaking pace." if 100 <= wpm <= 170 else "Aim for a steady, conversational pace.",
            "Reduce repeated filler words." if filler_heavy else "Keep filler words limited.",
        ),
    )


COACH_MODE = "deterministic_fallback"
_MODES = ("text", "voice")
_MAX_ANSWER_CHARS = 20_000
_MAX_CARRIED = 5


@dataclass(frozen=True)
class Turn:
    """One interview_turns row. The last turn of an open session is the pending question."""

    question: str
    topic: str
    is_follow_up: bool
    answer: str | None = None
    review: AnswerReview | None = None
    delivery_metrics: DeliveryMetrics | None = None
    delivery: DeliveryEstimate | None = None


@dataclass(frozen=True)
class Session:
    role: str
    role_key: str
    mode: str
    carried_weak_areas: tuple[str, ...]
    turns: tuple[Turn, ...]
    ended: bool = False
    coach_mode: str = COACH_MODE


@dataclass(frozen=True)
class Feedback:
    summary: str
    average_score: float
    weak_areas: tuple[str, ...]
    strengths: tuple[str, ...]
    improvements: tuple[str, ...]
    answer_reviews: tuple[Turn, ...]
    carried_weak_areas: tuple[str, ...]
    coach_mode: str = COACH_MODE


def _next_question(
    role_key: str, carried: tuple[str, ...], asked: set[str], past: Sequence[str] = ()
) -> Question:
    """Earlier weak areas first, then the role bank, then general questions, then varied scenarios.
    Questions from `past` interviews (oldest first) wait until every new one is used, then the one asked
    longest ago comes first."""
    last_asked = {text: i for i, text in enumerate(past)}
    pool = sorted(_ROLE_BANKS[role_key] + _GENERAL, key=lambda q: last_asked.get(q.text, -1))
    for area in carried:
        for q in pool:
            if q.topic == area and q.text not in asked:
                return q
    for q in pool:
        if q.text not in asked:
            return q
    bank = _ROLE_BANKS[role_key]
    i = 0
    while True:
        base = bank[(i // len(_ANGLES)) % len(bank)]
        cycle = i // (len(_ANGLES) * len(bank))
        text = f"{_ANGLES[i % len(_ANGLES)]} {base.text}" + (f" (variation {cycle + 1})" if cycle else "")
        if text not in asked:
            return Question(text, base.topic)
        i += 1


def start_session(
    target_role: str, mode: str, past_weak_areas: Sequence[str] = (), past_questions: Sequence[str] = ()
) -> Session:
    """past_weak_areas: weak areas from earlier sessions for the same role key.
    past_questions: questions this person answered in other sessions for it, oldest first."""
    role_key = resolve_role(target_role)
    if mode not in _MODES:
        raise InterviewError("invalid_mode", "Interview mode must be text or voice.")
    cleaned = (area.strip().lower() for area in past_weak_areas)
    carried = tuple(dict.fromkeys(area for area in cleaned if area))[:_MAX_CARRIED]
    first = _next_question(role_key, carried, set(), past_questions)
    return Session(
        role=target_role.strip(),
        role_key=role_key,
        mode=mode,
        carried_weak_areas=carried,
        turns=(Turn(first.text, first.topic, is_follow_up=False),),
    )


def current_turn(session: Session) -> Turn | None:
    last = session.turns[-1]
    return None if session.ended or last.answer is not None else last


def answer_question(
    session: Session, text: str, delivery_metrics: object = None, past_questions: Sequence[str] = ()
) -> Session:
    turn = current_turn(session)
    if turn is None:
        raise InterviewError("interview_ended", "This interview has ended.")
    answer = text.strip()
    if not answer:
        raise InterviewError("answer_empty", "The answer is empty.")
    if len(answer) > _MAX_ANSWER_CHARS:
        raise InterviewError("answer_too_long", f"Answers are limited to {_MAX_ANSWER_CHARS} characters.")
    metrics = delivery = None
    if delivery_metrics is not None:
        if session.mode != "voice":
            raise InterviewError(
                "invalid_delivery_metrics", "Delivery metrics are only accepted in voice mode."
            )
        metrics = parse_delivery_metrics(delivery_metrics)
        delivery = estimate_delivery(metrics, len(_words(answer)))

    review = score_answer(session.role_key, turn.question, answer, allow_follow_up=not turn.is_follow_up)
    asked = {t.question for t in session.turns}
    if review.follow_up in asked:
        review = replace(review, follow_up=None)
    answered = Turn(turn.question, turn.topic, turn.is_follow_up, answer, review, metrics, delivery)
    if review.follow_up is not None:
        nxt = Turn(review.follow_up, turn.topic, is_follow_up=True)
    else:
        q = _next_question(session.role_key, session.carried_weak_areas, asked, past_questions)
        nxt = Turn(q.text, q.topic, is_follow_up=False)
    return replace(session, turns=(*session.turns[:-1], answered, nxt))


def end_session(session: Session) -> Session:
    return session if session.ended else replace(session, ended=True)


def build_feedback(session: Session) -> Feedback:
    reviewed = [(t, t.review) for t in session.turns if t.review is not None]
    scores = [review.score for _, review in reviewed]
    average = round(sum(scores) / len(scores), 1) if scores else 0.0
    weak = tuple(dict.fromkeys(t.topic for t, review in reviewed if review.score <= 2))
    practised = {t.topic for t, _ in reviewed}
    carried = session.carried_weak_areas
    improved = [f"Improved on {a} since last session." for a in carried if a in practised and a not in weak]
    still_weak = [f"Keep practising {a}: it was a weak area last time too." for a in carried if a in weak]
    strengths = [*improved, *(s for _, review in reviewed for s in review.strengths)]
    improvements = [*still_weak, *(i for _, review in reviewed for i in review.improvements)]
    summary = f"{len(reviewed)} answer(s) recorded; average score {average}/5."
    if carried:
        summary += f" Carried over from earlier sessions: {', '.join(carried)}."
    return Feedback(
        summary=summary,
        average_score=average,
        weak_areas=weak,
        strengths=tuple(dict.fromkeys(strengths))[:8],
        improvements=tuple(dict.fromkeys(improvements))[:8],
        answer_reviews=tuple(t for t, _ in reviewed),
        carried_weak_areas=carried,
    )


@dataclass(frozen=True)
class ResumeFacts:
    name: str | None
    skills: tuple[str, ...]
    education: tuple[str, ...]
    experience: tuple[str, ...]


def _clean(value: object, max_chars: int) -> str:
    return " ".join(value.split())[:max_chars] if isinstance(value, str) else ""


def _clean_list(value: object, max_items: int, max_chars: int) -> tuple[str, ...]:
    if not isinstance(value, list | tuple):
        return ()
    unique: dict[str, str] = {}
    for item in value:
        cleaned = _clean(item, max_chars)
        if cleaned:
            unique.setdefault(cleaned.lower(), cleaned)
    return tuple(unique.values())[:max_items]


def _education_line(item: Education) -> str:
    parts = [item.degree, item.institute]
    if item.year is not None and str(item.year) not in item.institute:
        parts.append(str(item.year))
    return ", ".join(part for part in parts if part.strip())


def _experience_line(item: Experience) -> str:
    line = f"{item.title} at {item.org}" if item.org.strip() else item.title
    if item.months:
        line += f" ({item.months} month{'' if item.months == 1 else 's'})"
    return line


def bounded_resume_facts(parsed: ParsedResume) -> ResumeFacts:
    """The only resume data the LLM coach may see. Raw resume text and section previews never pass."""
    return ResumeFacts(
        name=_clean(parsed.name, 100) or None,
        skills=_clean_list(parsed.skill_names, 30, 50),
        education=_clean_list([_education_line(e) for e in parsed.education], 5, 200),
        experience=_clean_list([_experience_line(e) for e in parsed.experience], 8, 240),
    )
