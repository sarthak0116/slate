import json
import logging
from collections.abc import Callable, Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import Engine, text

from slate.feeds.refresh import refresh
from slate.feeds.sources import Board, FetchError, SourceConfig
from tests.test_auth import make_settings
from tests.test_migrations import INSERT_DRAFT, INSERT_RESUME

FIX = Path(__file__).resolve().parents[1] / "fixtures" / "feeds"
NOW = datetime(2026, 12, 14, 12, 0, tzinfo=UTC)
CONFIG = SourceConfig(
    boards=(
        Board("greenhouse", "stripe", "Stripe"),
        Board("lever", "paytm", "Paytm"),
        Board("ashby", "composio", "Composio"),
    ),
    adzuna_queries=("data analyst",),
    adzuna_pages=1,
)
ROUTES = {
    "boards-api.greenhouse.io/v1/boards/stripe": "greenhouse_stripe.json",
    "api.lever.co/v0/postings/paytm": "lever_paytm.json",
    "api.ashbyhq.com/posting-api/job-board/composio": "ashby_composio.json",
    "api.adzuna.com": "adzuna_page1.json",
}


def fake_fetch(overrides: dict[str, bytes | Exception] | None = None) -> Callable[[str], bytes]:
    def fetch(url: str) -> bytes:
        for prefix, value in (overrides or {}).items():
            if prefix in url:
                if isinstance(value, Exception):
                    raise value
                return value
        for prefix, name in ROUTES.items():
            if prefix in url:
                return (FIX / name).read_bytes()
        raise AssertionError(url)

    return fetch


@pytest.fixture(autouse=True)
def clean_jobs(engine: Engine) -> Iterator[None]:
    yield
    with engine.begin() as connection:
        connection.execute(text("delete from jobs where source <> 'sample'"))


@pytest.fixture
def settings(migrated_url: str) -> Any:
    return make_settings(migrated_url, adzuna_app_id="id1", adzuna_app_key="key1")


def rows(engine: Engine, where: str = "source <> 'sample'") -> list[Any]:
    with engine.connect() as connection:
        return list(connection.execute(text(f"select * from jobs where {where} order by source, source_id")))


def test_refresh_stores_only_india_intern_and_entry(engine: Engine, settings: Any) -> None:
    report = refresh(engine, settings, fake_fetch(), NOW, CONFIG)
    stored = rows(engine)
    assert stored and report.stored == len(stored)
    assert all(r.level in ("intern", "entry") for r in stored)
    assert report.dropped_level > 0 and report.dropped_place > 0
    titles = {r.title for r in stored}
    assert "Data Analyst - Fresher" in titles and "Software Developer Intern" in titles
    assert "Senior Data Engineer" not in titles and "Account Executive, AI Sales" not in titles
    adzuna = next(r for r in stored if r.title == "Data Analyst - Fresher")
    assert adzuna.source == "adzuna" and adzuna.source_name == "Adzuna"
    assert {"sql", "excel", "tableau"} <= set(adzuna.skills)
    assert all(r.observed == "present" and r.last_seen_at == NOW for r in stored)


def test_missing_after_complete_board_fetch_is_no_longer_listed(engine: Engine, settings: Any) -> None:
    refresh(engine, settings, fake_fetch(), NOW, CONFIG)
    data = json.loads((FIX / "greenhouse_stripe.json").read_text())
    gone = data["jobs"].pop(0)
    later = NOW + timedelta(hours=6)
    refresh(engine, settings, fake_fetch({"greenhouse.io": json.dumps(data).encode()}), later, CONFIG)
    (row,) = rows(engine, f"source = 'greenhouse:stripe' and source_id = '{gone['id']}'")
    assert row.observed == "missing_after_complete_refresh" and row.last_seen_at == NOW
    others = rows(engine, f"source = 'greenhouse:stripe' and source_id <> '{gone['id']}'")
    assert others and all(r.observed == "present" for r in others)


def test_failed_board_marks_unknown_and_others_still_refresh(
    engine: Engine, settings: Any, caplog: pytest.LogCaptureFixture
) -> None:
    refresh(engine, settings, fake_fetch(), NOW, CONFIG)
    broken = FetchError.for_url("https://api.adzuna.com/v1/api/jobs/in/search/1?app_key=key1", "timed out")
    caplog.set_level(logging.WARNING, logger="slate.feeds")
    report = refresh(
        engine,
        settings,
        fake_fetch({"greenhouse.io": FetchError("boom"), "api.adzuna.com": broken}),
        NOW + timedelta(hours=6),
        CONFIG,
    )
    assert "greenhouse:stripe" in report.failed and "adzuna" in report.failed
    assert {r.observed for r in rows(engine, "source = 'greenhouse:stripe'")} == {"fetch_failed"}
    assert {r.observed for r in rows(engine, "source = 'lever:paytm'")} == {"present"}
    assert "key1" not in caplog.text and "greenhouse:stripe" in caplog.text


def test_no_adzuna_key_skips_adzuna(engine: Engine, migrated_url: str) -> None:
    report = refresh(engine, make_settings(migrated_url), fake_fetch(), NOW, CONFIG)
    assert report.skipped == ("adzuna",)
    assert not rows(engine, "source = 'adzuna'") and rows(engine, "source = 'lever:paytm'")


def test_board_copy_wins_over_adzuna_duplicate(engine: Engine, settings: Any) -> None:
    board = json.loads((FIX / "greenhouse_stripe.json").read_text())["jobs"][0]
    dup = {
        "results": [
            {
                "id": "9",
                "title": board["title"],
                "company": {"display_name": "Stripe"},
                "location": {"display_name": "Bangalore, Karnataka"},
                "created": "2026-12-10T08:00:00Z",
                "redirect_url": "https://www.adzuna.in/details/9",
                "description": "Associate role",
            }
        ]
    }
    refresh(engine, settings, fake_fetch({"api.adzuna.com": json.dumps(dup).encode()}), NOW, CONFIG)
    assert not rows(engine, "source = 'adzuna'")
    assert rows(engine, f"source = 'greenhouse:stripe' and source_id = '{board['id']}'")


def test_adzuna_absent_is_not_no_longer_listed(engine: Engine, settings: Any) -> None:
    refresh(engine, settings, fake_fetch(), NOW, CONFIG)
    empty = json.dumps({"results": []}).encode()
    refresh(engine, settings, fake_fetch({"api.adzuna.com": empty}), NOW + timedelta(hours=6), CONFIG)
    adzuna = rows(engine, "source = 'adzuna'")
    assert adzuna and all(r.observed == "present" and r.last_seen_at == NOW for r in adzuna)


def test_purge_deletes_unseen_after_14_days(engine: Engine, settings: Any) -> None:
    refresh(engine, settings, fake_fetch(), NOW, CONFIG)
    empty = json.dumps({"results": []}).encode()
    later = NOW + timedelta(days=15)
    report = refresh(engine, settings, fake_fetch({"api.adzuna.com": empty}), later, CONFIG)
    assert not rows(engine, "source = 'adzuna'") and report.purged > 0
    assert rows(engine, "source = 'lever:paytm'")


def test_purge_keeps_rows_a_draft_points_at(engine: Engine, settings: Any) -> None:
    refresh(engine, settings, fake_fetch(), NOW, CONFIG)
    (row,) = rows(engine, "source = 'adzuna' and source_id = '4701001'")
    user = "00000000-0000-0000-0000-0000000000f1"
    with engine.begin() as connection:
        connection.execute(text(f"insert into users (id, is_anonymous) values ('{user}', false)"))
        connection.execute(text(INSERT_RESUME))
        connection.execute(text(INSERT_DRAFT.format(job=f"'{row.id}'", target="null")))
    try:
        empty = json.dumps({"results": []}).encode()
        refresh(engine, settings, fake_fetch({"api.adzuna.com": empty}), NOW + timedelta(days=15), CONFIG)
        assert rows(engine, "source = 'adzuna' and source_id = '4701001'")
    finally:
        with engine.begin() as connection:
            connection.execute(text("delete from users where id = :u"), {"u": user})


def test_refresh_is_repeatable(engine: Engine, settings: Any) -> None:
    refresh(engine, settings, fake_fetch(), NOW, CONFIG)
    first = [(r.source, r.source_id, r.id) for r in rows(engine)]
    refresh(engine, settings, fake_fetch(), NOW + timedelta(hours=6), CONFIG)
    assert [(r.source, r.source_id, r.id) for r in rows(engine)] == first


def test_an_unexpected_error_on_one_board_does_not_stop_the_refresh(engine: Engine, settings: Any) -> None:
    import http.client

    refresh(engine, settings, fake_fetch(), NOW, CONFIG)
    report = refresh(
        engine,
        settings,
        fake_fetch({"greenhouse.io": http.client.IncompleteRead(b"")}),
        NOW + timedelta(hours=6),
        CONFIG,
    )
    assert "greenhouse:stripe" in report.failed
    assert {r.observed for r in rows(engine, "source = 'greenhouse:stripe'")} == {"fetch_failed"}
    assert rows(engine, "source = 'lever:paytm'") and rows(engine, "source = 'adzuna'")
