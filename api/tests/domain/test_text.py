import pytest

from slate.domain.interview import InterviewError, answer_question, start_session
from slate.domain.text import is_storable

BAD = ["a\x00b", "half an emoji \ud83d"]


@pytest.mark.parametrize("text", BAD)
def test_text_the_database_cannot_hold(text: str) -> None:
    assert not is_storable(text)


def test_ordinary_text_can_be_stored() -> None:
    assert is_storable("Asha 👩\u200d💻, नमस्ते\t\r\n")


@pytest.mark.parametrize("text", BAD)
def test_an_answer_is_refused(text: str) -> None:
    with pytest.raises(InterviewError) as caught:
        answer_question(start_session("Data Analyst", "text"), text)
    assert caught.value.code == "answer_unreadable"


@pytest.mark.parametrize("bad", ["\x00", "\ud83d"])
def test_a_role_is_refused(bad: str) -> None:
    with pytest.raises(InterviewError) as caught:
        start_session(f"Data {bad}Analyst", "text")
    assert caught.value.code == "role_unknown"
