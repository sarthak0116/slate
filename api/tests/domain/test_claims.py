from dataclasses import replace

import pytest

from slate.domain.claims import HONEST_LIMITS, check_claims
from slate.domain.grounding import Violation
from slate.domain.resume import ParsedResume, parse_text
from slate.domain.review import apply_skill_review

SOURCE = (
    "Asha Verma\n"
    "B.Tech Computer Science, IIITM Gwalior, 2027\n"
    "Intern at ExampleCo (3 months)\n"
    "Skills: Python, Git, Excel\n"
    "Scored 8.1 CGPA, 72% in class 12.\n"
)


@pytest.fixture
def parsed() -> ParsedResume:
    return parse_text(SOURCE)


def codes(violations: list[Violation]) -> list[str]:
    return [v.code for v in violations]


def details(violations: list[Violation]) -> list[str]:
    return [v.detail for v in violations]


def test_supported_text_passes(parsed: ParsedResume) -> None:
    text = "I know Python and Excel and finished a 3 month internship. 8.1 CGPA, 72% in class 12. B.Tech."
    assert check_claims(text, SOURCE, parsed) == []


def test_skill_not_on_resume(parsed: ParsedResume) -> None:
    found = check_claims("Strong in SQL and Python.\nSkills: React", SOURCE, parsed)
    assert codes(found) == ["skill_not_on_resume", "skill_not_on_resume"]
    assert sorted(details(found)) == ["react", "sql"]


def test_negated_skill_still_fails_closed(parsed: ParsedResume) -> None:
    assert codes(check_claims("I do not know SQL.", SOURCE, parsed)) == ["skill_not_on_resume"]


def test_user_confirmed_and_self_reported_skills_count(parsed: ParsedResume) -> None:
    reviewed = apply_skill_review(parsed, ["python"], [], ["SQL"], True)
    assert check_claims("Python and SQL.", SOURCE, reviewed) == []


def test_removed_skill_no_longer_counts(parsed: ParsedResume) -> None:
    reviewed = apply_skill_review(parsed, [], ["excel"], [], True)
    assert codes(check_claims("Excel.", SOURCE, reviewed)) == ["skill_not_on_resume"]


@pytest.mark.parametrize(
    "text",
    [
        "I have 3 years of experience.",
        "6 months of industry work",
        "2+ yrs experience",
        "a 1.5 year stint",
        "three years of Python",
        "Two-year stint in analytics",
        "twelve months of industry work",
    ],
)
def test_inflated_experience(parsed: ParsedResume, text: str) -> None:
    assert codes(check_claims(text, SOURCE, parsed)) == ["experience_exceeds_resume"]


def test_experience_within_total_passes(parsed: ParsedResume) -> None:
    assert check_claims("A 3-month internship, 2 months on dashboards.", SOURCE, parsed) == []
    assert check_claims("A three-month internship, two months on dashboards.", SOURCE, parsed) == []


def test_experience_claim_wrapped_across_lines_is_caught(parsed: ParsedResume) -> None:
    assert codes(check_claims("I have 2\nyears of work.", SOURCE, parsed)) == ["experience_exceeds_resume"]


def test_experience_sums_entries() -> None:
    source = "Asha Verma\nIntern at ExampleCo (3 months)\nAnalyst at OtherCo (9 months)\nSkills: Python\n"
    parsed = parse_text(source)
    assert check_claims("1 year of experience", source, parsed) == []
    assert codes(check_claims("13 months", source, parsed)) == ["experience_exceeds_resume"]


def test_percentage_not_in_source(parsed: ParsedResume) -> None:
    found = check_claims("Improved accuracy by 40%", SOURCE, parsed)
    assert codes(found) == ["percentage_not_in_source"] and details(found) == ["40%"]


def test_percentage_matches_whole_numbers_only(parsed: ParsedResume) -> None:
    assert codes(check_claims("Scored 2%", SOURCE, parsed)) == ["percentage_not_in_source"]
    assert codes(check_claims("Scored 72.5%", SOURCE, parsed)) == ["percentage_not_in_source"]
    assert check_claims("72 percent in class 12", SOURCE, parsed) == []


def test_gpa_not_in_source(parsed: ParsedResume) -> None:
    assert codes(check_claims("CGPA 9.4", SOURCE, parsed)) == ["gpa_not_in_source"]
    assert codes(check_claims("9.4 CGPA", SOURCE, parsed)) == ["gpa_not_in_source"]
    assert codes(check_claims("GPA: 8", SOURCE, parsed)) == ["gpa_not_in_source"]
    assert check_claims("GPA of 8.1/10", SOURCE, parsed) == []


def test_gpa_three_does_not_match_three_point_five() -> None:
    source = "Asha Verma\nB.Tech, IIITM Gwalior, 2027\nGPA 3.5\nSkills: Python\n"
    parsed = parse_text(source)
    assert codes(check_claims("GPA 3", source, parsed)) == ["gpa_not_in_source"]
    assert codes(check_claims("GPA 5", source, parsed)) == ["gpa_not_in_source"]
    assert check_claims("GPA 3.5", source, parsed) == []


def test_degree_not_in_qualification_lines(parsed: ParsedResume) -> None:
    found = check_claims("MBA graduate", SOURCE, parsed)
    assert codes(found) == ["degree_not_in_source"] and details(found) == ["mba"]
    assert codes(check_claims("I have a PhD", SOURCE, parsed)) == ["degree_not_in_source"]


def test_degree_spellings_are_equivalent(parsed: ParsedResume) -> None:
    assert check_claims("BTech student, B. Tech 2027, B.TECH", SOURCE, parsed) == []


def test_degree_only_in_goal_line_does_not_count() -> None:
    source = "Asha Verma\nB.Sc Physics, Gwalior College, 2025\nPlanning to pursue an MBA.\nSkills: Excel\n"
    parsed = parse_text(source)
    assert codes(check_claims("MBA", source, parsed)) == ["degree_not_in_source"]
    assert check_claims("B.Sc graduate", source, parsed) == []


def test_mastered_is_not_a_degree(parsed: ParsedResume) -> None:
    assert check_claims("I mastered Excel.", SOURCE, parsed) == []


def test_known_gaps_are_not_detected(parsed: ParsedResume) -> None:
    """Documented limits: invented employers and qualifier inflation pass the rule checks."""
    assert check_claims("I led engineering at Google. Advanced Excel.", SOURCE, parsed) == []


def test_honest_limits_name_what_checks_cannot_catch() -> None:
    for phrase in ("paraphrase", "advanced Excel", "employers", "projects"):
        assert phrase in HONEST_LIMITS


def test_empty_resume_experience_rejects_any_duration(parsed: ParsedResume) -> None:
    bare = replace(parsed, experience=())
    assert codes(check_claims("1 month", SOURCE, bare)) == ["experience_exceeds_resume"]
