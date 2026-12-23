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
from slate.domain.skills import skills_in_order
from slate.domain.text import is_storable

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
    why: str | None = None  # what in the job or the resume it rests on, in words for the person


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
# A job with no bank of its own: its planned questions, then the general ones.
GENERAL_KEY = "general"
INTRODUCTION = Question("Please introduce yourself, the way you would in a real interview.", "introduction")
# How often each subject is followed up on what the person said, before the interview turns to another. The
# first subject is the introduction.
_FOLLOW_UPS_PER_SUBJECT = (2, 3, 2)
QUESTIONS = sum(1 + n for n in _FOLLOW_UPS_PER_SUBJECT)
_DEEP_DIVES = {q.text: q.deep_dives for bank in (*_ROLE_BANKS.values(), _GENERAL) for q in bank}


def _words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def resolve_role(target_role: str) -> str:
    """Map a free-text target role to a role key, ignoring seniority words like "intern"."""
    words = [w for w in _words(target_role) if w not in _ROLE_MODIFIERS]
    key = _ALIASES.get(" ".join(words))
    if key is None or not is_storable(target_role):
        raise InterviewError("role_unknown", "There is no interview question bank for this role yet.")
    return key


def role_questions(role_key: str) -> tuple[Question, ...]:
    return _ROLE_BANKS.get(role_key, ())


_STOP = set(
    "what how why when where which who would could should your you the and for with from that this "
    "have had was were are been being tell describe about time think most important part also all any "
    "each every same first more very just some their them then than they there into only such these "
    "those does did done will can not but its our name know like really thing things".split()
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
# Asked by the rules when the answer leaves no gap to point at, or the gap was already asked about.
_PROBES: tuple[str, ...] = (
    "Can you give me one real example, however small?",
    "What was your own part in that, and what did you do yourself?",
    "What was the hardest part of that, and how did you get past it?",
    "What would you do differently if you did it again?",
    "How would you explain that to someone who has never done it?",
    "If you had to start on it tomorrow, what would you do first?",
)
_INTRODUCTION_PROBES = (
    "What have you done with that yourself, and what came of it?",
    "How has that prepared you for this role?",
)
_OPEN_PROBES = (
    "Tell me about one thing you have worked on. What did you do yourself, and what came of it?",
    "Which piece of your work are you proudest of, and why?",
)
_BACKGROUND = set(
    "student study studying studied degree college university school graduate graduated graduating year "
    "engineer engineering science developer analyst work worked working job intern interned internship "
    "experience btech bsc mba".split()
)
_WORK = _ACTION | set(
    "project projects internship interned made make developed wrote led organised organized won ran "
    "launched automated trained published volunteered".split()
)
_REASON_TO_APPLY = set(
    "want role position job career goal hope interested interests passionate enjoy excited looking "
    "opportunity join".split()
)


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


def _deep_dive(dives: Sequence[DeepDive], answer_terms: set[str]) -> str | None:
    """The first of the question's deep dives that fits what the answer said."""
    for dive in dives:
        if not dive.when or dive.when & answer_terms:
            return dive.ask
    return None


def _score_introduction(answer: str) -> AnswerReview:
    """Score 1-5: one point, and one for each thing an introduction needs. A word check, like score_answer."""
    words = _words(answer)
    terms = set(words)
    n = len(words)
    background = bool(terms & _BACKGROUND)
    work = bool(terms & _WORK)
    reason = bool(terms & _REASON_TO_APPLY)
    detailed = n >= 45
    reasons = (
        f"Long enough to assess ({n} words)." if n >= 8 else f"Too short to assess ({n} words, 8 needed).",
        "Says what you study or do." if background else "Does not say what you study or do.",
        "Names something you have done." if work else "Names no project or work of your own.",
        "Says why you want this." if reason else "Gives no reason for wanting this role.",
        f"Detailed ({n} words)." if detailed else "Brief: under 45 words, so there is little to ask about.",
    )
    improvements = [
        tip
        for missing, tip in (
            (not background, "Start with who you are now: what you study or do, and where."),
            (not work, "Name one piece of work of your own, and what came of it."),
            (not reason, "End with why you want this role."),
            (not detailed, "Aim for about a minute: who you are, what you have done and why you are here."),
        )
        if missing
    ] or ["Keep this order: who you are, what you have done, and why you want this role."]
    strengths = [
        strength
        for met, strength in (
            (background, "Said who you are."),
            (work, "Named work of your own."),
            (reason, "Said why you want the role."),
        )
        if met and n >= 8
    ]
    score = 1 if n < 8 else 1 + sum((background, work, reason, detailed))
    feedback = (
        "The introduction is too short to assess."
        if n < 8
        else "The introduction says who you are, what you have done and why you want the role."
        if score == 5
        else "The introduction leaves out something that an interviewer listens for."
    )
    return AnswerReview(score, reasons, feedback, tuple(strengths), tuple(improvements), None)


def score_answer(
    role_key: str,
    question: str,
    answer: str,
    allow_follow_up: bool = True,
    deep_dives: Sequence[DeepDive] | None = None,
    context: str = "",
) -> AnswerReview:
    """Score 1-5 against a fixed rubric. A 5 needs every criterion at full strength: at least three
    question terms (or all of them), two distinct actions, a measured number and an outcome word, and
    45+ words that state the reasoning or trade-off. It is a word check, not a judgement of depth.

    context: what was said before on the subject, whose words also count as the question's. A follow-up
    such as "And who used it?" has almost none of its own."""
    if question == INTRODUCTION.text:
        return _score_introduction(answer)
    words = _words(answer)
    answer_terms = set(words)
    question_terms = {w for w in _words(question) if len(w) > 2 and w not in _STOP}
    said_before = {w for w in _words(context) if len(w) > 2 and w not in _STOP}
    matched = sorted(question_terms & answer_terms) or sorted(said_before & answer_terms)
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
        follow_up = _deep_dive(
            _DEEP_DIVES.get(question, ()) if deep_dives is None else deep_dives, answer_terms
        )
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
MIXED_COACH = "mixed"  # the model wrote some of the questions; the scoring is still the rules'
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
    # Questions made for this job and this resume when the interview started. They come first.
    plan: tuple[Question, ...] = ()

    def planned(self, text: str) -> Question | None:
        return next((q for q in self.plan if q.text == text), None)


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
    role_key: str,
    carried: tuple[str, ...],
    asked: set[str],
    past: Sequence[str] = (),
    plan: tuple[Question, ...] = (),
) -> Question:
    """The questions planned for this job first. Then earlier weak areas, then the role bank, then
    general questions. Questions from `past` interviews (oldest first) wait until every new one is used,
    then the one asked longest ago comes first."""
    last_asked = {text: i for i, text in enumerate(past)}
    bank = role_questions(role_key)
    pool = sorted(plan + bank + _GENERAL, key=lambda q: last_asked.get(q.text, -1))
    for group in ([q for q in plan if q.text not in last_asked], pool):
        for area in carried:
            for q in group:
                if q.topic == area and q.text not in asked:
                    return q
        for q in group:
            if q.text not in asked:
                return q
    raise AssertionError("an interview has fewer subjects than there are general questions")


def start_session(
    target_role: str,
    mode: str,
    past_weak_areas: Sequence[str] = (),
    *,
    plan: tuple[Question, ...] = (),
    role_key: str | None = None,
    coach_mode: str = COACH_MODE,
) -> Session:
    """past_weak_areas: weak areas from earlier sessions for the same role key.
    plan: questions made for this job and resume. role_key: the question bank, when the role is a job's
    title rather than the name of a bank."""
    role_key = role_key or resolve_role(target_role)
    if mode not in _MODES:
        raise InterviewError("invalid_mode", "Interview mode must be text or voice.")
    cleaned = (area.strip().lower() for area in past_weak_areas)
    carried = tuple(dict.fromkeys(area for area in cleaned if area))[:_MAX_CARRIED]
    return Session(
        role=target_role.strip(),
        role_key=role_key,
        mode=mode,
        carried_weak_areas=carried,
        turns=(Turn(INTRODUCTION.text, INTRODUCTION.topic, is_follow_up=False),),
        coach_mode=coach_mode,
        plan=plan,
    )


def current_turn(session: Session) -> Turn | None:
    last = session.turns[-1]
    return None if session.ended or last.answer is not None else last


def subject(session: Session) -> tuple[Turn, ...]:
    """The turns on the subject at hand: its question and the follow-ups so far."""
    start = max(i for i, t in enumerate(session.turns) if not t.is_follow_up)
    return session.turns[start:]


def follow_up_is_next(session: Session) -> bool:
    """Whether the answer to the pending question is followed up, rather than left for another subject."""
    if len(session.turns) >= QUESTIONS:
        return False
    subjects = sum(not t.is_follow_up for t in session.turns)
    allowed = _FOLLOW_UPS_PER_SUBJECT[min(subjects, len(_FOLLOW_UPS_PER_SUBJECT)) - 1]
    return len(subject(session)) - 1 < allowed


def _follow_up_by_rules(session: Session, answer: str, review: AnswerReview) -> str:
    """A follow-up on the answer for when the model has written none. Never one asked before."""
    asked = {t.question for t in session.turns}
    introducing = subject(session)[0].question == INTRODUCTION.text
    if not introducing and review.follow_up is not None and review.follow_up not in asked:
        return review.follow_up
    words = _words(answer)
    skills = skills_in_order(answer)
    anchor = skills[0] if skills else None if introducing or len(words) < 8 else _anchor(words)
    # "That" is the skill named; with none, the introduction leaves nothing for "that" to mean.
    probes = _PROBES if not introducing else (_INTRODUCTION_PROBES if skills else _OPEN_PROBES)
    probe = next(p for p in probes if not any(q.endswith(p) for q in asked))
    return probe if anchor is None else f'You mentioned "{anchor}". {probe}'


def answer_question(
    session: Session,
    text: str,
    delivery_metrics: object = None,
    past_questions: Sequence[str] = (),
    follow_up: str | None = None,
) -> Session:
    """Score the answer and put the next question, or end after the last one.

    past_questions: questions this person answered in other sessions for the role, oldest first.
    follow_up: a question the model wrote from this answer. Used only when a follow-up is next and it was
    not asked before; otherwise the rules write one."""
    turn = current_turn(session)
    if turn is None:
        raise InterviewError("interview_ended", "This interview has ended.")
    answer = text.strip()
    if not answer:
        raise InterviewError("answer_empty", "The answer is empty.")
    if len(answer) > _MAX_ANSWER_CHARS:
        raise InterviewError("answer_too_long", f"Answers are limited to {_MAX_ANSWER_CHARS} characters.")
    if not is_storable(answer):
        raise InterviewError("answer_unreadable", "The answer contains characters that are not valid text.")
    metrics = delivery = None
    if delivery_metrics is not None:
        metrics = parse_delivery_metrics(delivery_metrics)
        delivery = estimate_delivery(metrics, len(_words(answer)))

    said = subject(session)
    planned = session.planned(said[0].question)
    asked = {t.question for t in session.turns}
    dives = planned.deep_dives if planned else _DEEP_DIVES.get(said[0].question, ())
    followed = follow_up_is_next(session)
    review = score_answer(
        session.role_key,
        turn.question,
        answer,
        allow_follow_up=followed,
        deep_dives=[d for d in dives if d.ask not in asked],
        context=" ".join(f"{t.question} {t.answer}" for t in said[:-1]),
    )
    if followed:
        written = follow_up if follow_up and follow_up not in asked else None
        review = replace(review, follow_up=written or _follow_up_by_rules(session, answer, review))
    answered = Turn(turn.question, turn.topic, turn.is_follow_up, answer, review, metrics, delivery)
    nxt: tuple[Turn, ...] = ()
    if review.follow_up is not None:
        nxt = (Turn(review.follow_up, turn.topic, is_follow_up=True),)
    elif len(session.turns) < QUESTIONS:
        q = _next_question(session.role_key, session.carried_weak_areas, asked, past_questions, session.plan)
        nxt = (Turn(q.text, q.topic, is_follow_up=False),)
    # One spoken answer makes it a voice interview, however it was started.
    mode = session.mode if metrics is None else "voice"
    return replace(session, mode=mode, turns=(*session.turns[:-1], answered, *nxt), ended=not nxt)


def spoken_words(session: Session, position: int, part: str) -> str | None:
    """What Chalk says aloud: a question, the same on a video call, or a review. None when it is not there."""
    if not 0 <= position < len(session.turns):
        return None
    turn = session.turns[position]
    if part == "review":
        if turn.review is None:
            return None
        return (
            f"{turn.review.score} out of 5. {turn.review.feedback} Next time: {turn.review.improvements[0]}"
        )
    if part == "question" or (position > 0 and turn.is_follow_up):
        return turn.question
    return ("Thank you. " if position else "Hello, I am Slate. Let us start. ") + turn.question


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
        coach_mode=session.coach_mode,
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
