import json
from dataclasses import asdict

import pytest

from slate.domain.interview import (
    COACH_MODE,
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


def pending(session: Session) -> str:
    turn = current_turn(session)
    assert turn is not None
    return turn.question


def test_session_starts_with_the_first_role_question_pending() -> None:
    session = start_session("Data Analyst", "text")
    assert session.role == "Data Analyst"
    assert session.role_key == "data_analyst"
    assert session.coach_mode == COACH_MODE == "deterministic_fallback"
    assert pending(session) == role_questions("data_analyst")[0].text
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
    assert feedback.weak_areas == ("sql",)


def test_at_most_one_follow_up_per_main_question() -> None:
    session = answer_question(start_session("Data Analyst", "text"), SQL_GAP)
    follow_up = current_turn(session)
    assert follow_up is not None and follow_up.is_follow_up
    assert follow_up.question.startswith('You mentioned "')
    assert follow_up.topic == "sql"

    session = answer_question(session, SQL_GAP + " I would check again.")
    assert session.turns[1].review is not None and session.turns[1].review.follow_up is None
    nxt = current_turn(session)
    assert nxt is not None and not nxt.is_follow_up
    assert nxt.question == role_questions("data_analyst")[1].text


def test_hr_role_gets_hr_questions_and_a_follow_up_on_what_was_said() -> None:
    session = start_session("human relations", "text")
    assert "hiring manager" in pending(session).lower()
    session = answer_question(
        session,
        "I would first clarify the role requirements with the manager, agree on essential criteria, "
        "document the decision, and use the same criteria for every candidate.",
    )
    turn = current_turn(session)
    assert turn is not None and turn.is_follow_up
    assert "criteria" in turn.question


def test_questions_never_repeat_even_past_every_bank_until_explicit_end() -> None:
    session = start_session("Human Relations", "text")
    for _ in range(150):
        session = answer_question(session, GAPPY * 4)
    questions = [turn.question for turn in session.turns]
    assert len(questions) == len(set(questions)) == 151
    assert any("(variation 2)" in q for q in questions)
    for turn, nxt in zip(session.turns, session.turns[1:], strict=False):
        assert turn.review is not None
        assert nxt.is_follow_up == (turn.review.follow_up is not None)
    assert not session.ended

    ended = end_session(session)
    assert ended.ended
    assert len(build_feedback(ended).answer_reviews) == 150
    with pytest.raises(InterviewError) as caught:
        answer_question(ended, "one more answer")
    assert caught.value.code == "interview_ended"
    assert end_session(ended) == ended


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
    session = answer_question(start_session("Data Analyst", "text"), "short")
    assert build_feedback(session).weak_areas == ("sql",)
    assert build_feedback(start_session("Data Analyst", "text")).weak_areas == ()
    assert build_feedback(start_session("Data Analyst", "text")).average_score == 0


def test_earlier_weak_areas_steer_questions_and_show_in_feedback() -> None:
    session = start_session("Data Analyst", "text", past_weak_areas=["Missing data", "sql", "not a topic"])
    assert session.carried_weak_areas == ("missing data", "sql", "not a topic")
    assert current_turn(session) == session.turns[0]
    assert session.turns[0].topic == "missing data"

    session = answer_question(session, MISSING_STRONG)
    assert pending(session) == role_questions("data_analyst")[0].text  # sql comes next
    session = answer_question(session, "short")
    feedback = build_feedback(session)
    assert feedback.carried_weak_areas == ("missing data", "sql", "not a topic")
    assert "Improved on missing data since last session." in feedback.strengths
    assert "Keep practising sql: it was a weak area last time too." in feedback.improvements
    assert "missing data, sql, not a topic" in feedback.summary


def test_weak_areas_from_one_session_carry_into_the_next() -> None:
    first = end_session(answer_question(start_session("Applied Scientist", "text"), "short"))
    weak = build_feedback(first).weak_areas
    assert weak == ("data quality",)
    second = start_session("Applied Scientist", "text", past_weak_areas=weak)
    assert second.turns[0].topic == "data quality"


def test_voice_answers_carry_a_rule_based_delivery_estimate() -> None:
    session = answer_question(start_session("Data Analyst", "voice"), GAPPY, VOICE)
    turn = session.turns[0]
    assert turn.delivery is not None and turn.delivery.method == "rule_based"
    assert turn.delivery_metrics is not None and turn.delivery_metrics.words_per_minute == 132


def test_delivery_metrics_are_validated_and_voice_only() -> None:
    with pytest.raises(InterviewError) as text_mode:
        answer_question(start_session("Data Analyst", "text"), GAPPY, VOICE)
    assert text_mode.value.code == "invalid_delivery_metrics"
    with pytest.raises(InterviewError) as bad:
        answer_question(start_session("Data Analyst", "voice"), GAPPY, {**VOICE, "extra": 1})
    assert bad.value.code == "invalid_delivery_metrics"


def test_session_state_is_plain_serialisable_data() -> None:
    session = answer_question(start_session("Data Analyst", "voice"), GAPPY, VOICE)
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
    session = answer_question(start_session("Data Analyst", "text"), answer)
    turn = current_turn(session)
    assert turn is not None and turn.is_follow_up and turn.topic == "sql"
    assert about in turn.question
    assert session.turns[0].review is not None and session.turns[0].review.follow_up == turn.question


def test_a_full_answer_gets_the_harder_question_too() -> None:
    full = SQL_JOIN + " " + "I chose a left join because some orders had no customer, and documented it. " * 2
    session = answer_question(start_session("Data Analyst", "text"), full)
    assert session.turns[0].review is not None and session.turns[0].review.score >= 4
    assert "fifty million" in pending(session)


def test_an_off_topic_answer_gets_no_harder_question() -> None:
    session = answer_question(
        start_session("Data Analyst", "text"), "I built a group for football and joined 3 teams last summer."
    )
    turn = current_turn(session)
    assert turn is not None and not turn.is_follow_up


def test_questions_asked_before_come_after_new_ones_oldest_first() -> None:
    bank = [q.text for q in role_questions("data_analyst")]
    assert pending(start_session("Data Analyst", "text", past_questions=bank[:2])) == bank[2]

    session = start_session("Data Analyst", "text", past_questions=bank[:2])
    session = answer_question(session, "short", past_questions=bank[:2])
    assert pending(session) == bank[3]


def test_once_everything_was_asked_the_oldest_comes_first() -> None:
    session = start_session("Data Analyst", "text")
    for _ in range(40):
        session = answer_question(session, "short")
    everything = [t.question for t in session.turns]
    assert pending(start_session("Data Analyst", "text", past_questions=everything)) == everything[0]
    again = [*everything, everything[0]]
    assert pending(start_session("Data Analyst", "text", past_questions=again)) == everything[1]


def test_a_weak_area_still_comes_before_a_new_question() -> None:
    first = role_questions("data_analyst")[0]
    session = start_session("Data Analyst", "text", [first.topic], past_questions=[first.text])
    assert pending(session) == first.text
