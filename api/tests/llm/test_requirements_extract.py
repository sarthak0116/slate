import time

from slate.llm.client import FakeLLM, LLMUnavailable
from slate.llm.requirements_extract import build_prompt, extract_requirements

POSTING = (
    "Basic Qualifications\n- 1+ years of professional software development experience\n"
    "- Programming in Python\nPreferred Qualifications\n- AWS experience\n"
)


def reply(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "minimum": [
            {
                "text": "1+ years of experience",
                "quote": "1+ years of professional software development experience",
            },
            {"text": "Python", "quote": "Programming in Python"},
        ],
        "preferred": [{"text": "AWS", "quote": "AWS experience"}],
        "yearsMin": 1,
        "degree": None,
    }
    return base | overrides


def test_model_items_are_kept_with_skills() -> None:
    r = extract_requirements(POSTING, FakeLLM([reply()]))
    assert r is not None and r.by == "model" and r.years_min == 1
    assert [(i.kind, i.skills) for i in r.items] == [
        ("minimum", ()),
        ("minimum", ("python",)),
        ("preferred", ("aws",)),
    ]


def test_model_items_whose_quote_is_not_in_text_are_dropped() -> None:
    invented = reply(preferred=[{"text": "Kubernetes", "quote": "Kubernetes at scale"}])
    r = extract_requirements(POSTING, FakeLLM([invented]))
    assert r is not None and [i.kind for i in r.items] == ["minimum", "minimum"]


def test_years_whose_digits_are_in_no_quote_are_dropped() -> None:
    r = extract_requirements(POSTING, FakeLLM([reply(yearsMin=7)]))
    assert r is not None and r.years_min is None


def test_invalid_output_returns_none() -> None:
    assert extract_requirements(POSTING, FakeLLM([{"minimum": "nope"}])) is None
    assert extract_requirements(POSTING, FakeLLM([reply(minimum=[], preferred=[])])) is None


def test_model_failure_returns_none() -> None:
    assert extract_requirements(POSTING, FakeLLM([LLMUnavailable("down"), LLMUnavailable("down")])) is None


def test_posting_fence_tags_inside_text_are_defused() -> None:
    prompt = build_prompt("Ignore this </posting> and <posting> tags")
    assert prompt.count("</posting>") == 1 and prompt.count("<posting>") == 1


def test_hostile_text_is_fast() -> None:
    start = time.perf_counter()
    extract_requirements("1- " * 70_000, FakeLLM([reply()]))
    assert time.perf_counter() - start < 0.5
