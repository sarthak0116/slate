import pytest

from slate.domain.interview import InterviewError, resolve_role, role_questions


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
    for key in ("human_resources", "data_analyst", "applied_scientist"):
        questions = role_questions(key)
        assert len(questions) == 12
        assert len({q.text for q in questions}) == 12
        assert all(q.topic for q in questions)


def test_hr_bank_is_not_a_software_bank() -> None:
    first = role_questions("human_resources")[0].text.lower()
    assert "hiring manager" in first
    assert "project" not in first
