from collections.abc import Callable
from pathlib import Path

import pytest

from slate.feeds.sources import (
    Board,
    FetchError,
    fetch_adzuna,
    fetch_board,
    load_config,
    urllib_fetch,
)

FIX = Path(__file__).resolve().parents[1] / "fixtures" / "feeds"


def fixture_fetch(name: str) -> Callable[[str], bytes]:
    return lambda url: (FIX / name).read_bytes()


def test_greenhouse_parses_text_and_ids() -> None:
    posts = fetch_board(Board("greenhouse", "stripe", "Stripe"), fixture_fetch("greenhouse_stripe.json"))
    assert len(posts) == 4
    p = next(p for p in posts if p.title == "Credit Risk Operations Associate")
    assert p.source == "greenhouse:stripe" and p.source_name == "Stripe careers page"
    assert p.company == "Stripe" and p.location == "Bangalore"
    assert "<" not in p.text and "&lt;" not in p.text and "About Stripe" in p.text
    assert p.url.startswith("https://") and p.posted_at is not None


def test_lever_parses_and_marks_india_by_country() -> None:
    posts = fetch_board(Board("lever", "paytm", "Paytm"), fixture_fetch("lever_paytm.json"))
    p = next(p for p in posts if p.title == "Associate - Motor Insurance")
    assert p.source == "lever:paytm" and p.source_name == "Paytm careers page"
    assert p.location == "Noida, Uttar Pradesh, India" and p.url.startswith("https://jobs.lever.co/")
    assert p.text and p.posted_at is not None


def test_ashby_parses_listed_jobs() -> None:
    posts = fetch_board(Board("ashby", "composio", "Composio"), fixture_fetch("ashby_composio.json"))
    p = next(p for p in posts if p.title == "Product Ops Intern")
    assert p.source == "ashby:composio" and p.location == "Bangalore" and p.remote is False
    assert p.url.startswith("https://jobs.ashbyhq.com/")


def test_adzuna_builds_url_and_parses() -> None:
    seen: list[str] = []

    def fetch(url: str) -> bytes:
        seen.append(url)
        return (FIX / "adzuna_page1.json").read_bytes()

    posts = fetch_adzuna("data analyst", 1, "id1", "key1", fetch)
    assert seen[0].startswith("https://api.adzuna.com/v1/api/jobs/in/search/1?")
    assert "what=data+analyst" in seen[0] and "results_per_page=50" in seen[0]
    assert len(posts) == 3 and all(p.source == "adzuna" and p.source_name == "Adzuna" for p in posts)
    first = posts[0]
    assert first.company == "Ledgerline Analytics" and "<b>" not in first.text and "0-1 years" in first.text


def test_board_bad_json_is_fetch_error() -> None:
    with pytest.raises(FetchError):
        fetch_board(Board("greenhouse", "stripe", "Stripe"), lambda url: b"<html>")


def test_fetch_error_hides_query_string() -> None:
    err = FetchError.for_url("https://api.adzuna.com/v1/api/jobs/in/search/1?app_key=SECRET", "timed out")
    assert "SECRET" not in str(err) and "api.adzuna.com" in str(err)


def test_urllib_fetch_refuses_other_hosts() -> None:
    with pytest.raises(FetchError):
        urllib_fetch("https://example.com/x")
    with pytest.raises(FetchError):
        urllib_fetch("http://api.lever.co/v0/postings/x")


def test_config_has_the_29_boards() -> None:
    cfg = load_config()
    assert len(cfg.boards) == 29 and Board("lever", "paytm", "Paytm") in cfg.boards
    assert 1 <= cfg.adzuna_pages <= 2 and len(cfg.adzuna_queries) == 10


def test_urllib_fetch_wraps_http_protocol_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    import http.client
    import urllib.request

    def broken(*args: object, **kwargs: object) -> object:
        raise http.client.IncompleteRead(b"partial")

    monkeypatch.setattr(urllib.request, "urlopen", broken)
    with pytest.raises(FetchError):
        urllib_fetch("https://api.lever.co/v0/postings/x?mode=json")
