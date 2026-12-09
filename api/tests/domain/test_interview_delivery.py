import math

import pytest

from slate.domain.interview import InterviewError, estimate_delivery, parse_delivery_metrics

VALID = {
    "wordsPerMinute": 132,
    "pauseRatio": 0.22,
    "fillerWords": 1,
    "volumeVariation": 0.2,
    "pitchRange": 80,
}


def test_valid_metrics_parse() -> None:
    metrics = parse_delivery_metrics(VALID)
    assert metrics.words_per_minute == 132
    assert metrics.filler_words == 1


@pytest.mark.parametrize(
    "raw",
    [
        None,
        [],
        "fast",
        {k: v for k, v in VALID.items() if k != "pitchRange"},
        {**VALID, "durationSeconds": 42},
        {**VALID, "wordsPerMinute": math.nan},
        {**VALID, "wordsPerMinute": math.inf},
        {**VALID, "wordsPerMinute": 10**400},
        {**VALID, "pauseRatio": "0.2"},
        {**VALID, "pauseRatio": True},
        {**VALID, "pauseRatio": 1.5},
        {**VALID, "wordsPerMinute": -1},
        {**VALID, "pitchRange": 501},
        {**VALID, "fillerWords": 2.5},
    ],
)
def test_invalid_metrics_are_rejected(raw: object) -> None:
    with pytest.raises(InterviewError) as caught:
        parse_delivery_metrics(raw)
    assert caught.value.code == "invalid_delivery_metrics"


def test_delivery_estimate_is_labelled_rule_based() -> None:
    estimate = estimate_delivery(parse_delivery_metrics(VALID), answer_words=40)
    assert estimate.method == "rule_based"
    assert "Rule-based estimate" in estimate.note
    assert estimate.score == 4


def test_slow_hesitant_delivery_scores_low() -> None:
    raw = {**VALID, "wordsPerMinute": 50, "pauseRatio": 0.7, "fillerWords": 10}
    estimate = estimate_delivery(parse_delivery_metrics(raw), answer_words=40)
    assert estimate.score == 1
    assert "Reduce repeated filler words." in estimate.improvements
