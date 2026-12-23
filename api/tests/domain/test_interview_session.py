import json
from collections.abc import Sequence
from dataclasses import asdict

import pytest

from slate.domain.interview import (
    COACH_MODE,
    INTRODUCTION,
    InterviewError,
    Session,
    answer_question,
    build_feedback,
    current_turn,
    end_session,
    role_questions,
    start_session,
)

GAPPY = (
    "I would listen to each person, establish the facts, check the relevant policy, agree practical next "
    "steps, document the decision, and follow up to make sure the issue is resolved."
)
SQL_GAP = (
    "I wrote a query to answer the business question, then I would check the totals and review the joins."
)
MISSING_STRONG = (
    "I would first measure how many values are missing in the column and check whether the gaps are random. "
    "Because the column drives revenue reporting, I compared imputation with dropping rows on a holdout "
    "sample, chose median imputation, and documented it. The result kept totals within 2 percent of the "
    "audited figures, so I flagged the remaining risk to the team."
)
VOICE = {
    "wordsPerMinute": 132,
    "pauseRatio": 0.22,
    "fillerWords": 1,
    "volumeVariation": 0.2,
    "pitchRange": 80,
}


INTRO = "I am a computer science student in Pune, and I built a sales dashboard. I want this job."


def past_introduction(session: Session, past_questions: Sequence[str] = ()) -> Session:
    """The interview with its first subject after the introduction pending."""
    for _ in range(3):
        session = answer_question(session, INTRO, past_questions=past_questions)
    return session


def opened(role: str = "Data Analyst", mode: str = "text", past_weak_areas: Sequence[str] = ()) -> Session:
    return past_introduction(start_session(role, mode, past_weak_areas))


def pending(session: Session) -> str:
    turn = current_turn(session)
    assert turn is not None
    return turn.question


def test_session_starts_with_a_question_pending() -> None:
    session = start_session("Data Analyst", "text")
    assert session.role == "Data Analyst"
    assert session.role_key == "data_analyst"
    assert session.coach_mode == COACH_MODE == "deterministic_fallback"
    assert pending(session) == INTRODUCTION.text
    assert session.turns[0].answer is None


def test_unknown_role_and_mode_are_rejected() -> None:
    with pytest.raises(InterviewError) as role:
        start_session("Astronaut", "text")
    assert role.value.code == "role_unknown"
    with pytest.raises(InterviewError) as mode:
        start_session("Data Analyst", "video")
    assert mode.value.code == "invalid_mode"


def test_short_answer_keeps_the_session_open_and_is_a_weak_area() -> None:
    session = answer_question(start_session("Data Analyst", "text"), "short")
    assert session.turns[0].review is not None
    assert session.turns[0].review.score == 1
    assert not session.ended
    feedback = build_feedback(session)
    assert feedback.coach_mode == "deterministic_fallback"
    assert feedback.weak_areas == ("introduction",)


def test_a_follow_up_by_the_rules_picks_up_a_word_of_the_answer() -> None:
    session = answer_question(opened(), SQL_GAP)
    follow_up = current_turn(session)
    assert follow_up is not None and follow_up.is_follow_up
    assert follow_up.question.startswith('You mentioned "')
    assert follow_up.topic == "sql"


def test_hr_role_gets_hr_questions_and_a_follow_up_on_what_was_said() -> None:
    session = opened("human relations")
    assert "hiring manager" in pending(session).lower()
    session = answer_question(
        session,
        "I would first clarify the role requirements with the manager, agree on essential criteria, "
        "document the decision, and use the same criteria for every candidate.",
    )
    turn = current_turn(session)
    assert turn is not None and turn.is_follow_up
    assert "criteria" in turn.question


def test_empty_and_oversized_answers_are_rejected() -> None:
    session = start_session("Data Analyst", "text")
    with pytest.raises(InterviewError) as empty:
        answer_question(session, "   ")
    assert empty.value.code == "answer_empty"
    with pytest.raises(InterviewError) as long:
        answer_question(session, "a" * 20_001)
    assert long.value.code == "answer_too_long"


def test_feedback_preserves_the_exact_answer_and_averages_scores() -> None:
    exact = "I queried the sales table, removed duplicate rows, and checked totals against the source report."
    session = answer_question(start_session("Data Analyst", "text"), exact)
    session = answer_question(session, "short")
    feedback = build_feedback(session)
    assert feedback.answer_reviews[0].answer == exact
    scores = [t.review.score for t in feedback.answer_reviews if t.review]
    assert feedback.average_score == round(sum(scores) / len(scores), 1)
    assert feedback.summary.startswith("2 answer(s) recorded")


def test_unfinished_session_weak_areas_hold_topics_only() -> None:
    assert "sql" in build_feedback(answer_question(opened(), "short")).weak_areas
    assert build_feedback(start_session("Data Analyst", "text")).weak_areas == ()
    assert build_feedback(start_session("Data Analyst", "text")).average_score == 0


def test_earlier_weak_areas_steer_questions_and_show_in_feedback() -> None:
    session = opened(past_weak_areas=["Missing data", "sql", "not a topic"])
    assert session.carried_weak_areas == ("missing data", "sql", "not a topic")
    assert session.turns[3].topic == "missing data"

    for _ in range(4):
        session = answer_question(session, MISSING_STRONG)
    assert pending(session) == role_questions("data_analyst")[0].text  # sql comes next
    session = answer_question(session, "short")
    feedback = build_feedback(session)
    assert feedback.carried_weak_areas == ("missing data", "sql", "not a topic")
    assert "Improved on missing data since last session." in feedback.strengths
    assert "Keep practising sql: it was a weak area last time too." in feedback.improvements
    assert "missing data, sql, not a topic" in feedback.summary


def test_weak_areas_from_one_session_carry_into_the_next() -> None:
    first = end_session(answer_question(opened("Applied Scientist"), "short"))
    weak = build_feedback(first).weak_areas
    assert weak == ("introduction", "data quality")
    assert opened("Applied Scientist", past_weak_areas=weak).turns[3].topic == "data quality"


def test_voice_answers_carry_a_rule_based_delivery_estimate() -> None:
    session = answer_question(start_session("Data Analyst", "voice"), GAPPY, VOICE)
    turn = session.turns[0]
    assert turn.delivery is not None and turn.delivery.method == "rule_based"
    assert turn.delivery_metrics is not None and turn.delivery_metrics.words_per_minute == 132


def test_a_spoken_answer_makes_a_written_interview_a_voice_one() -> None:
    written = answer_question(start_session("Data Analyst", "text"), GAPPY)
    assert written.mode == "text"
    assert answer_question(written, GAPPY + " Then I checked.", VOICE).mode == "voice"


def test_delivery_metrics_are_validated() -> None:
    with pytest.raises(InterviewError) as bad:
        answer_question(start_session("Data Analyst", "voice"), GAPPY, {**VOICE, "extra": 1})
    assert bad.value.code == "invalid_delivery_metrics"


def test_session_state_is_plain_serialisable_data() -> None:
    session = answer_question(start_session("Data Analyst", "voice"), "Hello there.", VOICE)
    restored = json.loads(json.dumps(asdict(session)))
    assert restored["role_key"] == "data_analyst"
    assert restored["turns"][0]["review"]["score"] == 1
    assert restored["turns"][0]["delivery_metrics"]["filler_words"] == 1


SQL_JOIN = (
    "I wrote a query for the business question that joined orders to customers and used a group by month, "
    "then checked the totals, and revenue matched within 1 percent."
)
SQL_WINDOW = SQL_JOIN.replace(
    "joined orders to customers and used a group by month", "used a window over orders"
)
SQL_PLAIN = SQL_JOIN.replace("joined orders to customers and used a group by month", "read the orders table")


@pytest.mark.parametrize(
    ("answer", "about"),
    [(SQL_JOIN, "fifty million"), (SQL_WINDOW, "subquery"), (SQL_PLAIN, "null values")],
)
def test_a_backed_up_answer_gets_a_harder_question_on_what_it_said(answer: str, about: str) -> None:
    session = answer_question(opened(), answer)
    turn = current_turn(session)
    assert turn is not None and turn.is_follow_up and turn.topic == "sql"
    assert about in turn.question
    assert session.turns[3].review is not None and session.turns[3].review.follow_up == turn.question


def test_a_full_answer_gets_the_harder_question_too() -> None:
    full = SQL_JOIN + " " + "I chose a left join because some orders had no customer, and documented it. " * 2
    session = answer_question(opened(), full)
    assert session.turns[3].review is not None and session.turns[3].review.score >= 4
    assert "fifty million" in pending(session)


def test_an_off_topic_answer_gets_no_harder_question() -> None:
    session = answer_question(opened(), "I built a group for football and joined 3 teams last summer.")
    harder = [d.ask for d in role_questions("data_analyst")[0].deep_dives]
    assert harder and pending(session) not in harder


def test_questions_asked_before_come_after_new_ones_oldest_first() -> None:
    bank = [q.text for q in role_questions("data_analyst")]
    session = past_introduction(start_session("Data Analyst", "text"), bank[:2])
    assert pending(session) == bank[2]
    for _ in range(4):
        session = answer_question(session, "short", past_questions=bank[:2])
    assert pending(session) == bank[3]


def test_once_everything_was_asked_the_oldest_comes_first() -> None:
    everything: list[str] = []
    for _ in range(40):
        session = past_introduction(start_session("Data Analyst", "text"), everything)
        everything.append(pending(session))
    first = everything[0]
    assert len(set(everything)) < 40, "every question was asked, and some of them twice"
    assert everything[everything.index(first, 1) + 1] == everything[1]


def test_a_weak_area_still_comes_before_a_new_question() -> None:
    first = role_questions("data_analyst")[0]
    session = past_introduction(start_session("Data Analyst", "text", [first.topic]), [first.text])
    assert pending(session) == first.text
