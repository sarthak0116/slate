from dataclasses import replace
from datetime import UTC, datetime, timedelta, timezone
from typing import Any

import pytest

from slate.domain.jobs import (
    JobCard,
    JobsError,
    Listing,
    freshness,
    location_candidates,
    match,
    search_jobs,
)
from tests.listings import sample_listings

NOW = datetime(2026, 11, 7, 12, 0, tzinfo=UTC)
SKILLS = ["python", "git", "excel", "communication"]


def listing(skills: list[str] | None = None, **changes: Any) -> Listing:
    base = Listing(
        source="test",
        source_id="j1",
        title="Backend Engineer",
        company="Acme",
        location="Indore",
        deadline="2026-12-01",
        url="https://example.com/a",
        skills=tuple(skills if skills is not None else ["python"]),
    )
    return replace(base, **changes)


FAKE = (
    listing(source_id="j_blr", title="Backend Intern", location="Bengaluru", skills=["python"]),
    listing(source_id="j_multi", title="Analyst", location="Pune, Maharashtra", skills=["sql"]),
    listing(source_id="j_remote", title="Designer", location="Remote", skills=["figma"]),
    listing(source_id="j_dual", title="SRE", location="Bengaluru, Mumbai", skills=["docker"]),
)


def ids(cards: tuple[JobCard, ...]) -> list[str]:
    return [c.source_id for c in cards]


# Matching


def test_matched_and_missing_keep_listing_order() -> None:
    m = match(["python", "git", "excel"], listing(["python", "sql", "excel", "statistics"]))
    assert m.matched_skills == ("python", "excel")
    assert m.missing_skills == ("sql", "statistics")


def test_case_and_whitespace_ignored_on_both_sides() -> None:
    assert match(["Python"], listing(["python", "sql"])).matched_skills == ("python",)
    m = match(["python"], listing(["Python", "SQL"]))
    assert (m.matched_skills, m.missing_skills) == (("Python",), ("SQL",))
    assert match([" Python "], listing(["python"])).matched_skills == ("python",)
    assert match(["machine  learning"], listing(["Machine Learning"])).missing_skills == ()


def test_skills_normalize_like_the_skill_catalog() -> None:
    # One normalizer for resume and listing skills: dash variants fold to "-", as in slate.domain.skills.
    assert match(["ci-cd"], listing(["CI\u2013CD"])).matched_skills == ("CI\u2013CD",)
    assert ids(search_jobs("ci-cd", "", [], (listing(["CI\u2014CD"], source_id="jd"),), now=NOW)) == ["jd"]


def test_listing_wording_is_kept_but_trimmed() -> None:
    assert match(["excel"], listing([" excel "])).matched_skills == ("excel",)


def test_no_resume_skills() -> None:
    m = match([], listing(["python", "sql"]))
    assert (m.matched_skills, m.missing_skills, m.match_score) == ((), ("python", "sql"), 0.0)


def test_no_listing_skills() -> None:
    m = match(["python"], listing([]))
    assert (m.matched_skills, m.missing_skills, m.match_score) == ((), (), 0.0)
    assert m.reason == "This listing names no required skills, so there is nothing to match against."


def test_repeated_required_skill_counts_once() -> None:
    m = match(["python"], listing(["python", "Python", "sql"]))
    assert (m.matched_skills, m.missing_skills) == (("python",), ("sql",))
    assert m.match_score == 0.5


def test_blank_skills_are_ignored() -> None:
    m = match(["", "  "], listing(["python", ""]))
    assert (m.matched_skills, m.missing_skills) == ((), ("python",))


def test_bare_string_resume_is_one_skill_not_characters() -> None:
    assert match("python", listing(["python"])).matched_skills == ("python",)


def test_score_is_share_of_distinct_required_skills() -> None:
    m = match(["python", "sql", "excel"], listing(["python", "sql", "excel", "statistics"]))
    assert m.match_score == 0.75
    assert match([" PYTHON"], listing(["Python", "sql"])).match_score == 0.5
    assert match(["a"], listing(["a", "b", "c"])).match_score == 0.33


def test_score_and_reason_agree() -> None:
    m = match(["python", "EXCEL"], listing(["Python", "python", "SQL", " excel "]))
    assert m.match_score == round(len(m.matched_skills) / 3, 2)
    assert "2 of 3" in m.reason


def test_reason_partial_match() -> None:
    m = match(["python", "excel"], listing(["python", "sql", "excel", "statistics"]))
    assert m.reason == "Matches 2 of 4 required skills: python, excel. Missing: sql, statistics."


def test_reason_no_match() -> None:
    assert match([], listing(["sql"])).reason == "Matches none of the 1 required skill. Missing: sql."


def test_reason_full_match_omits_missing_clause() -> None:
    assert match(["python"], listing(["python"])).reason == "Matches 1 of 1 required skill: python."


# Location


def test_all_cities_kept() -> None:
    assert location_candidates("Pune, Mumbai") == ("pune", "mumbai")


def test_slash_and_semicolon_split_and_aliases_apply_per_part() -> None:
    assert location_candidates("Bangalore/Bombay; Gurgaon") == ("bengaluru", "mumbai", "gurugram")


def test_new_delhi_is_delhi() -> None:
    assert location_candidates("New Delhi") == ("delhi",)


def test_remote_region_restriction_is_kept() -> None:
    assert location_candidates("Remote, US") == ("remote us", "us")
    assert location_candidates("Remote, US") != location_candidates("Remote, India")
    assert location_candidates("Remote") == ("remote",)
    assert location_candidates("remote,  us") == ("remote us", "us")


def test_remote_is_tied_to_its_region_in_either_order() -> None:
    assert location_candidates("India, Remote") == location_candidates("Remote, India")
    assert location_candidates("Remote / Mumbai") == ("remote mumbai", "mumbai")


def test_duplicates_removed_order_kept() -> None:
    assert location_candidates("Pune, pune , Mumbai") == ("pune", "mumbai")


def test_blank_location_has_no_candidates() -> None:
    assert location_candidates("") == ()
    assert location_candidates("   ") == ()


def search_location(location: str, listings: tuple[Listing, ...] = FAKE) -> list[str]:
    return ids(search_jobs("", location, [], listings, now=NOW))


def test_alias_matches_canonical_city() -> None:
    assert search_location("Bangalore") == ["j_blr", "j_dual"]


def test_location_query_ignores_case_and_whitespace() -> None:
    assert search_location("  bengaluru ") == ["j_blr", "j_dual"]


def test_location_query_uses_its_first_place() -> None:
    assert search_location("Bangalore, India") == ["j_blr", "j_dual"]
    assert search_location("Pune/Mumbai") == ["j_multi"]


def test_first_city_of_multi_region_label() -> None:
    assert search_location("pune") == ["j_multi"]


def test_second_city_of_multi_city_label_matches() -> None:
    assert search_location("mumbai") == ["j_dual"]


def test_alias_applies_to_every_named_place() -> None:
    assert search_location("Bombay") == ["j_dual"]


def test_region_part_of_label_matches() -> None:
    assert search_location("Maharashtra") == ["j_multi"]


def test_remote_stays_its_own_label() -> None:
    assert search_location("Remote") == ["j_remote"]


def test_plain_remote_does_not_match_remote_with_region() -> None:
    remote_india = (listing(source_id="j_rin", location="Remote, India"),)
    assert search_location("Remote", remote_india) == []
    assert search_location("remote, india", remote_india) == ["j_rin"]


def test_remote_with_region_matches_in_either_order() -> None:
    labels = (
        listing(source_id="j_ri", location="Remote, India"),
        listing(source_id="j_ir", location="India, Remote"),
    )
    assert search_location("Remote", labels) == []
    assert search_location("Remote India", labels) == ["j_ir", "j_ri"]
    assert search_location("India", labels) == ["j_ir", "j_ri"]


def test_remote_or_city_label_matches_the_city() -> None:
    assert search_location("Mumbai", (listing(source_id="j_rm", location="Remote / Mumbai"),)) == ["j_rm"]


def test_remote_is_never_matched_by_a_place() -> None:
    assert search_location("Indore", (FAKE[2],)) == []


def test_display_location_is_not_rewritten() -> None:
    assert search_jobs("", "Bangalore", [], FAKE, now=NOW)[0].location == "Bengaluru"


def test_empty_location_returns_everything() -> None:
    assert len(search_location("")) == 4


# Freshness


def test_present_and_recent_is_active() -> None:
    assert freshness(listing(updated_at=NOW - timedelta(days=6)), NOW) == "active"


def test_present_but_old_is_stale() -> None:
    assert freshness(listing(updated_at=NOW - timedelta(days=60)), NOW) == "stale"


def test_stale_boundary_counts_partial_days() -> None:
    assert freshness(listing(updated_at=NOW - timedelta(days=30, hours=12)), NOW) == "stale"
    assert freshness(listing(updated_at=NOW - timedelta(days=29, hours=12)), NOW) == "active"


def test_missing_or_naive_updated_at_is_unknown_age_and_stays_active() -> None:
    assert freshness(listing(updated_at=None), NOW) == "active"
    assert freshness(listing(updated_at=datetime(2026, 9, 1)), NOW) == "active"


def test_missing_after_complete_refresh_is_no_longer_listed() -> None:
    assert freshness(listing(observed="missing_after_complete_refresh"), NOW) == "no_longer_listed"


def test_fetch_failure_is_unknown() -> None:
    assert freshness(listing(observed="fetch_failed"), NOW) == "unknown"


def test_source_closure_is_closed() -> None:
    assert freshness(listing(observed="source_closed"), NOW) == "closed"


def test_aware_past_deadline_closes() -> None:
    assert freshness(listing(deadline="2026-11-01T00:00:00+00:00"), NOW) == "closed"
    assert freshness(listing(deadline="2026-11-01T00:00:00Z"), NOW) == "closed"


def test_aware_future_deadline_stays_active() -> None:
    assert freshness(listing(deadline="2026-12-01T00:00:00+00:00"), NOW) == "active"


def test_offset_timezone_compared_correctly() -> None:
    # 2026-11-08 03:00 IST is 2026-11-07 21:30 UTC: still in the future at NOW.
    assert freshness(listing(deadline="2026-11-08T03:00:00+05:30"), NOW) == "active"
    ist = timezone(timedelta(hours=5, minutes=30))
    assert freshness(listing(deadline="2026-11-07T17:00:00+05:30"), NOW.astimezone(ist)) == "closed"


def test_unprovable_deadline_never_closes() -> None:
    for deadline in ("2020-01-01T00:00:00", "next Friday", "", None):
        assert freshness(listing(deadline=deadline), NOW) == "active"


# A date-only deadline has passed once that date has ended everywhere: the next day at 12:00 UTC.
PAST_DEADLINE = listing(source_id="j_past", deadline="2026-11-30")


def test_date_only_deadline_open_until_its_date_ends_everywhere() -> None:
    assert freshness(PAST_DEADLINE, datetime(2026, 11, 30, 23, 59, tzinfo=UTC)) == "active"
    assert freshness(PAST_DEADLINE, datetime(2026, 12, 1, 11, 59, 59, 999999, tzinfo=UTC)) == "active"


def test_date_only_deadline_closes_at_noon_utc_the_next_day() -> None:
    assert freshness(PAST_DEADLINE, datetime(2026, 12, 1, 12, 0, tzinfo=UTC)) == "closed"
    assert freshness(PAST_DEADLINE, datetime(2026, 12, 8, 9, 0, tzinfo=UTC)) == "closed"


def test_date_only_deadline_boundary_ignores_the_timezone_of_now() -> None:
    ist = timezone(timedelta(hours=5, minutes=30))
    assert freshness(PAST_DEADLINE, datetime(2026, 12, 1, 17, 29, tzinfo=ist)) == "active"
    assert freshness(PAST_DEADLINE, datetime(2026, 12, 1, 17, 30, tzinfo=ist)) == "closed"


def test_latest_possible_date_only_deadline_stays_active() -> None:
    assert freshness(listing(deadline="9999-12-31"), NOW) == "active"


def test_naive_now_is_rejected() -> None:
    with pytest.raises(JobsError) as err:
        freshness(listing(), datetime(2026, 11, 7))
    assert err.value.code == "now_not_timezone_aware"


# Search


def test_every_card_carries_match_and_listing_fields() -> None:
    card = search_jobs("", "", SKILLS, (listing(["python", "sql"]),), now=NOW)[0]
    assert (card.source, card.source_id) == ("test", "j1")
    assert (card.title, card.company) == ("Backend Engineer", "Acme")
    assert (card.location, card.deadline, card.url) == ("Indore", "2026-12-01", "https://example.com/a")
    assert (card.match_score, card.matched_skills, card.missing_skills) == (0.5, ("python",), ("sql",))
    assert card.reason == "Matches 1 of 2 required skills: python. Missing: sql."
    assert card.freshness == "active"


def test_query_matches_title_or_skill_ignoring_case() -> None:
    listings = (listing(["Python", "FastAPI"], source_id="jx"),)
    assert ids(search_jobs("python", "", [], listings, now=NOW)) == ["jx"]
    assert ids(search_jobs("  BACKEND ", "", [], listings, now=NOW)) == ["jx"]
    assert search_jobs("zzzz", "", [], listings, now=NOW) == ()


def test_query_matches_whole_tokens_only() -> None:
    listings = (listing(["JavaScript"], source_id="js", title="Frontend Developer"),)
    assert search_jobs("java", "", [], listings, now=NOW) == ()
    assert ids(search_jobs("javascript", "", [], listings, now=NOW)) == ["js"]
    assert ids(search_jobs("frontend developer", "", [], listings, now=NOW)) == ["js"]
    assert search_jobs("front", "", [], listings, now=NOW) == ()


def test_sorted_by_score_then_identity() -> None:
    listings = (
        listing(["sql"], source="b", source_id="2"),
        listing(["python"], source="b", source_id="1"),
        listing(["sql"], source="a", source_id="9"),
    )
    assert [(c.source, c.source_id) for c in search_jobs("", "", ["python"], listings, now=NOW)] == [
        ("b", "1"),
        ("a", "9"),
        ("b", "2"),
    ]


def test_more_evidence_ranks_above_a_perfect_match_on_one_skill() -> None:
    listings = (
        listing(["sql"], source_id="one_of_one"),
        listing(["sql", "python", "tableau"], source_id="two_of_three"),
        listing(["sql", "docker"], source_id="one_of_two"),
        listing(["docker"], source_id="none"),
    )
    cards = search_jobs("", "", ["sql", "python"], listings, now=NOW)
    assert ids(cards) == ["two_of_three", "one_of_one", "one_of_two", "none"]


def test_soft_skills_count_for_less_than_tools() -> None:
    listings = (
        listing(["communication", "teamwork", "leadership"], source_id="soft"),
        listing(["sql", "docker"], source_id="tool"),
    )
    skills = ["communication", "teamwork", "leadership", "sql"]
    assert ids(search_jobs("", "", skills, listings, now=NOW)) == ["tool", "soft"]


def test_nothing_matched_ranks_zero() -> None:
    assert match([], listing(["python"])).fit_rank == 0.0
    assert match(["python"], listing([])).fit_rank == 0.0


def test_same_input_same_output_regardless_of_listing_order() -> None:
    first = search_jobs("", "", SKILLS, FAKE, now=NOW)
    assert first == search_jobs("", "", SKILLS, FAKE, now=NOW)
    assert first == search_jobs("", "", SKILLS, tuple(reversed(FAKE)), now=NOW)


def test_closed_and_no_longer_listed_are_hidden() -> None:
    closed = listing(deadline=(NOW - timedelta(days=2)).isoformat())
    gone = listing(source_id="gone", observed="missing_after_complete_refresh")
    assert search_jobs("", "", [], (closed, gone), now=NOW) == ()


def test_now_defaults_to_current_time() -> None:
    assert search_jobs("", "", [], (listing(deadline="9999-12-31"),))[0].freshness == "active"
    assert search_jobs("", "", [], (PAST_DEADLINE,)) == ()


# Sample data


def test_sample_listings_have_unique_stable_identity() -> None:
    listings = sample_listings()
    keys = [(item.source, item.source_id) for item in listings]
    assert len(keys) == 5
    assert len(set(keys)) == len(keys)
    assert keys[0] == ("sample", "job_001")


def test_sample_search_breakdown_and_filters() -> None:
    cards = search_jobs("", "", SKILLS, sample_listings(), now=NOW)
    card = next(c for c in cards if c.source_id == "job_001")
    assert card.match_score == 0.5
    assert (card.matched_skills, card.missing_skills) == (("python", "excel"), ("sql", "statistics"))
    assert ids(search_jobs("", "indore", SKILLS, sample_listings(), now=NOW)) == ["job_001", "job_004"]


def test_sample_listings_are_active() -> None:
    assert {c.freshness for c in search_jobs("", "", [], sample_listings(), now=NOW)} == {"active"}


def test_sample_listings_are_active_today() -> None:
    # The demo runs on these listings, so none may show closed in the current demo period.
    today = datetime(2026, 12, 8, 12, 0, tzinfo=UTC)
    assert {c.freshness for c in search_jobs("", "", [], sample_listings(), now=today)} == {"active"}


def test_adzuna_unseen_over_3_days_is_unknown() -> None:
    item = listing(source="adzuna", last_seen_at=NOW - timedelta(days=4))
    assert freshness(item, NOW) == "unknown"


def test_adzuna_seen_within_3_days_is_active() -> None:
    assert freshness(listing(source="adzuna", last_seen_at=NOW - timedelta(days=2)), NOW) == "active"


def test_board_unseen_is_not_unknown_by_age_alone() -> None:
    assert freshness(listing(source="lever:cred", last_seen_at=NOW - timedelta(days=4)), NOW) == "active"
