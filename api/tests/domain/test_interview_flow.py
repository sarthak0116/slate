"""Ten questions: an introduction, then three subjects, each followed up on what was just said."""

import pytest

from slate.domain.interview import (
    INTRODUCTION,
    QUESTIONS,
    InterviewError,
    Session,
    answer_question,
    build_feedback,
    current_turn,
    role_questions,
    start_session,
)

INTRO = (
    "I am a final year computer science student at a college in Pune. I built a dashboard in Python that cut "
    "the weekly report from 40 minutes to 5, and I interned with a retail team last summer. I want this data "
    "analyst role because I like turning messy numbers into decisions."
)


def play(session: Session, answer: str = INTRO) -> Session:
    while current_turn(session) is not None:
        session = answer_question(session, answer)
    return session


def test_it_opens_with_an_introduction() -> None:
    session = start_session("Data Analyst", "text", past_weak_areas=["sql"])
    assert session.turns[0].question == INTRODUCTION.text
    assert "introduce yourself" in INTRODUCTION.text.lower()
    assert session.turns[0].topic == "introduction"


@pytest.mark.parametrize("answer", [INTRO, "short", "I do not know.", "um"])
def test_each_subject_is_followed_up_two_or_three_times_then_left(answer: str) -> None:
    session = play(start_session("Data Analyst", "text"), answer)
    assert QUESTIONS == len(session.turns) == 10
    assert [t.is_follow_up for t in session.turns] == [
        *(False, True, True),
        *(False, True, True, True),
        *(False, True, True),
    ]
    assert len({t.question for t in session.turns}) == 10
    topics = [t.topic for t in session.turns]
    assert topics[0] == topics[2] and topics[3] == topics[6] and topics[7] == topics[9]
    assert len({topics[0], topics[3], topics[7]}) == 3
    assert session.turns[3].question == role_questions("data_analyst")[0].text


def test_it_ends_by_itself_after_the_last_answer() -> None:
    session = play(start_session("Data Analyst", "text"))
    assert session.ended and session.turns[-1].answer is not None
    assert len(build_feedback(session).answer_reviews) == 10
    with pytest.raises(InterviewError) as caught:
        answer_question(session, "one more")
    assert caught.value.code == "interview_ended"


def test_a_question_written_from_the_answer_is_asked_and_never_twice() -> None:
    session = start_session("Data Analyst", "text")
    session = answer_question(session, INTRO, follow_up="What did the dashboard replace?")
    assert session.turns[1].question == "What did the dashboard replace?"
    assert session.turns[0].review is not None
    assert session.turns[0].review.follow_up == "What did the dashboard replace?"
    session = answer_question(session, INTRO, follow_up="What did the dashboard replace?")
    assert session.turns[2].question != "What did the dashboard replace?" and session.turns[2].is_follow_up
    session = answer_question(session, INTRO, follow_up="Not now: it is time for another subject.")
    assert not session.turns[3].is_follow_up


def test_a_weak_area_is_the_first_subject_after_the_introduction() -> None:
    session = start_session("Data Analyst", "text", past_weak_areas=["missing data"])
    for _ in range(3):
        session = answer_question(session, INTRO)
    assert session.turns[3].topic == "missing data"


@pytest.mark.parametrize(
    ("answer", "score"),
    [
        (INTRO, 5),
        ("I am Asha, a computer science student from Pune.", 2),
        ("I am a student and I built a sales dashboard, and I want this job.", 4),
        ("Hello there.", 1),
    ],
)
def test_an_introduction_is_scored_on_what_an_introduction_needs(answer: str, score: int) -> None:
    review = answer_question(start_session("Data Analyst", "text"), answer).turns[0].review
    assert review is not None and review.score == score
    assert len(review.reasons) == 5 and review.improvements


def test_a_follow_up_may_be_answered_in_the_words_of_the_conversation() -> None:
    session = answer_question(start_session("Data Analyst", "text"), INTRO, follow_up="Who used it, and why?")
    session = answer_question(
        session, "The retail team opened the dashboard daily, which I measured: 12 people within two weeks."
    )
    review = session.turns[1].review
    assert review is not None and review.score >= 3, "it speaks of the dashboard, so it is on the subject"


def test_the_rules_quote_only_a_word_worth_asking_about() -> None:
    said = (
        "My name is Asha, I study at Pune. I built a dashboard in Python and checked it with the sales team."
    )
    session = start_session("Data Analyst", "text")
    while current_turn(session) is not None:
        session = answer_question(session, said)
    asked = [t.question for t in session.turns]
    assert asked[1].startswith('You mentioned "python".')
    assert not any(f'"{word}"' in question for question in asked[:3] for word in ("name", "asha"))
    short = answer_question(start_session("Data Analyst", "text"), "um, hello there")
    assert '"' not in short.turns[-1].question
