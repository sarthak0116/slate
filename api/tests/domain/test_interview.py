import pytest

from slate.domain.interview import InterviewError, resolve_role, role_questions, score_answer
from slate.domain.jobs import load_sample_listings

ROLE_KEYS = (
    "human_resources",
    "data_analyst",
    "applied_scientist",
    "backend_developer",
    "frontend_developer",
    "ml_engineer",
    "business_analyst",
)
IMBALANCED = "How would you evaluate an imbalanced classification model using precision and recall?"


@pytest.mark.parametrize(
    ("typed", "key"),
    [
        ("Data Analyst", "data_analyst"),
        ("  data   ANALYST ", "data_analyst"),
        ("Data Analyst Intern", "data_analyst"),
        ("Junior Data Analyst", "data_analyst"),
        ("HR", "human_resources"),
        ("human relations", "human_resources"),
        ("Human Resources", "human_resources"),
        ("HR Generalist", "human_resources"),
        ("Applied Scientist", "applied_scientist"),
        ("Backend Developer Intern", "backend_developer"),
        ("back-end engineer", "backend_developer"),
        ("Frontend Developer", "frontend_developer"),
        ("Front End Engineer", "frontend_developer"),
        ("Machine Learning Engineer", "ml_engineer"),
        ("ML Engineer", "ml_engineer"),
        ("Business Analyst", "business_analyst"),
    ],
)
def test_role_key_resolves_free_text_variants(typed: str, key: str) -> None:
    assert resolve_role(typed) == key


@pytest.mark.parametrize("typed", ["Astronaut", "", "   ", "intern", "data"])
def test_unknown_role_raises_role_unknown(typed: str) -> None:
    with pytest.raises(InterviewError) as caught:
        resolve_role(typed)
    assert caught.value.code == "role_unknown"
    assert caught.value.message.endswith(".")


def test_each_role_has_a_fixed_bank_of_distinct_topic_tagged_questions() -> None:
    for key in ROLE_KEYS:
        questions = role_questions(key)
        assert len(questions) == 12
        assert len({q.text for q in questions}) == 12
        assert all(q.topic for q in questions)


def test_every_sample_listing_title_has_a_question_bank() -> None:
    for item in load_sample_listings():
        assert resolve_role(item.title) in ROLE_KEYS


def test_role_banks_do_not_share_questions() -> None:
    texts = [q.text for key in ROLE_KEYS for q in role_questions(key)]
    assert len(set(texts)) == len(texts)


def test_hr_bank_is_not_a_software_bank() -> None:
    first = role_questions("human_resources")[0].text.lower()
    assert "hiring manager" in first
    assert "project" not in first


def test_short_answer_scores_one_with_a_reason() -> None:
    review = score_answer("data_analyst", "How would you check a dataset for bad data?", "short")
    assert review.score == 1
    assert review.feedback == "The answer is too short to assess."
    assert any("too short" in reason.lower() for reason in review.reasons)
    assert review.follow_up is None


def test_long_irrelevant_answer_is_not_rewarded_for_length() -> None:
    irrelevant = (
        "I am passionate about learning, teamwork, communication, and taking responsibility. "
        "I always try my best, stay positive, and work hard with everyone on the team. "
    ) * 3
    review = score_answer("applied_scientist", IMBALANCED, irrelevant)
    assert review.score == 1
    assert "does not clearly address" in review.feedback


def test_relevant_action_and_evidence_scores_three_not_by_length() -> None:
    answer = (
        "I compared precision and recall on the validation set and chose a threshold "
        "based on false-negative cost."
    )
    review = score_answer("applied_scientist", IMBALANCED, answer)
    assert review.score == 3
    assert "concrete action" in " ".join(review.strengths)


def test_hypothetical_actions_count_and_filler_words_are_not_evidence() -> None:
    answer = "I would compare both classes to pick a threshold from the validation data for the model."
    review = score_answer("applied_scientist", IMBALANCED, answer)
    assert review.score == 2
    assert "Names a concrete action." in review.reasons
    assert "Gives no evidence or outcome." in review.reasons


def test_detailed_answer_that_covers_only_two_question_terms_scores_four() -> None:
    answer = (
        "I compared precision and recall on a held-out validation set because accuracy hides the "
        "minority class. I measured recall at several thresholds, reviewed the confusion matrix with "
        "the fraud team, and chose the threshold where recall reached 0.82 at an acceptable review cost. "
        "Afterwards false negatives fell by 30 percent in the next month of monitoring and alerts."
    ) * 2
    review = score_answer("applied_scientist", IMBALANCED, answer)
    assert review.score == 4
    assert review.follow_up is None


FULL_ANSWER = (
    "For an imbalanced classification model I compared precision and recall on a held-out validation "
    "set instead of accuracy, because accuracy hides the minority class. I measured recall at several "
    "thresholds, reviewed the confusion matrix with the fraud team, and chose the threshold where recall "
    "reached 0.82 at an acceptable review cost. Afterwards false negatives fell by 30 percent in the next "
    "month of monitoring."
)


def test_five_needs_every_criterion_at_full_strength() -> None:
    review = score_answer("applied_scientist", IMBALANCED, FULL_ANSWER)
    assert review.score == 5
    assert review.follow_up is None
    assert review.improvements


@pytest.mark.parametrize(
    "weakened",
    [
        FULL_ANSWER.replace("0.82", "a good level").replace("30 percent", "a lot"),
        FULL_ANSWER.replace("instead of accuracy, because accuracy hides", "since it hides"),
        FULL_ANSWER.replace("measured", "looked at")
        .replace("reviewed", "discussed")
        .replace("chose", "kept")
        .replace("compared", "looked at"),
    ],
    ids=["no-measured-number", "no-reasoning", "one-action"],
)
def test_strong_answer_missing_one_full_criterion_scores_four(weakened: str) -> None:
    assert score_answer("applied_scientist", IMBALANCED, weakened).score == 4


def test_rubric_reasons_cover_every_criterion_in_order() -> None:
    review = score_answer("data_analyst", "How would you check a dataset for bad data?", "short")
    assert len(review.reasons) == 5
    assert review.reasons[1] == "Does not use any key term from the question."


def test_hr_answer_gets_hr_specific_improvement_and_a_follow_up_on_what_was_said() -> None:
    question = role_questions("human_resources")[0].text
    answer = (
        "I would first clarify the role requirements with the manager, agree on essential criteria, "
        "document the decision, and use the same criteria for every candidate."
    )
    review = score_answer("human_resources", question, answer)
    assert review.follow_up is not None
    assert '"criteria"' in review.follow_up
    assert any("selection criteria" in item.lower() for item in review.improvements)


def test_follow_up_can_be_switched_off() -> None:
    answer = "I would compare both classes to pick a threshold from the validation data for the model."
    assert score_answer("applied_scientist", IMBALANCED, answer, allow_follow_up=False).follow_up is None
