import uuid

import pytest

from slate.domain.drafts import DraftError, ResumeVersion
from slate.domain.resume import parse_text
from slate.domain.reword import suggest_rewording
from slate.llm.client import FakeLLM, LLMUnavailable
from tests.domain.test_rearrange import SOURCE

LINE = "• Made dashboards in Excel for the sales team"
DRAFT = f"Priya Sharma\n{LINE}\n• Organised the intern townhall"


def resume() -> ResumeVersion:
    return ResumeVersion(uuid.uuid4(), SOURCE, parse_text(SOURCE))


def test_suggestion_keeps_the_bullet_and_lists_words_that_are_new() -> None:
    llm = FakeLLM([{"line": "Built Excel dashboards the sales team used each week"}])
    found = suggest_rewording(LINE, DRAFT, resume(), ["excel"], llm)
    assert found.line == LINE
    assert found.suggestion == "• Built Excel dashboards the sales team used each week"
    assert found.new_words == ("built", "used", "week")
    assert "Excel" in llm.prompts[0] and "Made dashboards in Excel for the sales team" in llm.prompts[0]


def test_a_line_not_in_the_draft_is_refused_without_a_model_call() -> None:
    llm = FakeLLM([])
    with pytest.raises(DraftError) as caught:
        suggest_rewording("• Led a team of 40", DRAFT, resume(), ["excel"], llm)
    assert caught.value.code == "line_not_in_draft"
    assert llm.prompts == []


@pytest.mark.parametrize(
    "reply",
    [
        "Built 12 Excel dashboards for the sales team",  # a number the line does not have
        "Made dashboards in Excel and Tableau for the sales team",  # a skill not on the resume
        "Made advanced dashboards in Excel for the sales team",  # an inflating word
        "Made dashboards in Excel for Google's sales team",  # a name the line does not have
    ],
)
def test_suggestions_that_add_facts_are_refused(reply: str) -> None:
    with pytest.raises(DraftError) as caught:
        suggest_rewording(LINE, DRAFT, resume(), ["excel"], FakeLLM([{"line": reply}]))
    assert caught.value.code == "rewording_unsafe"


@pytest.mark.parametrize("script", [[LLMUnavailable("down")], [{"text": "no line field"}], [{"line": ""}]])
def test_model_failure_is_unavailable(script: list[dict[str, object] | LLMUnavailable]) -> None:
    with pytest.raises(DraftError) as caught:
        suggest_rewording(LINE, DRAFT, resume(), ["excel"], FakeLLM(script))
    assert caught.value.code == "ai_unavailable"
