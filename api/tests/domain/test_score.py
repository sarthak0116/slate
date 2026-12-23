from slate.domain.resume import parse_text
from slate.domain.score import score_resume

GOOD = """Rohan Mehta
rohan@example.com | +91 98765 43210

SKILLS
Python, SQL, Excel, Tableau, Git, Docker, Java, React

EXPERIENCE
Data Analyst Intern, Acme Analytics (Jun 2024 - Nov 2024, 6 months)
• Built 12 dashboards used by 4 teams
• Reduced report time by 30% with Python scripts
• Automated weekly exports for 200 stores

EDUCATION
B.Tech Computer Science, IIITM Gwalior, 2025
"""


def check(text: str, check_id: str) -> tuple[int, int, str]:
    score = score_resume(text, parse_text(text))
    c = next(c for c in score.checks if c.id == check_id)
    return c.points, c.max, c.detail


def test_total_is_the_sum_and_never_above_100() -> None:
    score = score_resume(GOOD, parse_text(GOOD))
    assert score.total == sum(c.points for c in score.checks)
    assert sum(c.max for c in score.checks) == 100


def test_same_resume_same_score() -> None:
    assert score_resume(GOOD, parse_text(GOOD)) == score_resume(GOOD, parse_text(GOOD))


def test_contact_details() -> None:
    assert check(GOOD, "contact")[:2] == (10, 10)
    no_contact = GOOD.replace("rohan@example.com | +91 98765 43210", "Pune")
    assert check(no_contact, "contact")[0] == 0


def test_sections_count_each_one_found() -> None:
    assert check(GOOD, "sections")[:2] == (20, 20)
    without_education = GOOD.split("EDUCATION")[0]
    points, _, detail = check(without_education, "sections")
    assert points < 20 and "education" in detail.lower()


def test_skills_tied_to_lines() -> None:
    assert check(GOOD, "skills")[:2] == (15, 15)
    few = GOOD.replace("Python, SQL, Excel, Tableau, Git, Docker, Java, React", "Python, SQL")
    assert 0 < check(few, "skills")[0] < 15


def test_results_with_numbers_ignore_years() -> None:
    assert check(GOOD, "numbers")[:2] == (20, 20)
    only_years = (
        GOOD.replace("12 dashboards used by 4 teams", "dashboards in 2024")
        .replace("by 30% with", "with")
        .replace("for 200 stores", "for stores")
    )
    assert check(only_years, "numbers")[0] == 0


def test_action_verbs() -> None:
    assert check(GOOD, "verbs")[:2] == (10, 10)
    passive = (
        GOOD.replace("• Built", "• Responsible for")
        .replace("• Reduced", "• Worked on reducing")
        .replace("• Automated", "• Duties included")
    )
    assert check(passive, "verbs")[0] == 0


def test_dates_on_roles() -> None:
    assert check(GOOD, "dates")[:2] == (10, 10)
    undated = GOOD.replace(" (Jun 2024 - Nov 2024, 6 months)", "")
    assert check(undated, "dates")[0] == 0


def test_length() -> None:
    assert check(GOOD, "length")[0] < 10  # short sample
    long = GOOD + "\n".join("• Worked closely with the analytics team on reports" for _ in range(40))
    assert check(long, "length")[0] == 10


def test_first_person() -> None:
    assert check(GOOD, "voice")[:2] == (5, 5)
    assert check(GOOD + "\nI love data and my goal is growth", "voice")[0] == 0


def test_dates_ignore_description_sentences_under_a_role() -> None:
    text = GOOD.replace(
        "• Built 12 dashboards used by 4 teams",
        "Worked with the analytics team on weekly reports for store managers.\n"
        "Helped clean the sales data every Friday before the review meeting.\n"
        "• Built 12 dashboards used by 4 teams",
    )
    points, _, detail = check(text, "dates")
    assert points == 10
    assert detail.startswith("1 of 1 roles")


def test_a_very_short_resume_never_scores_as_good() -> None:
    score = score_resume(GOOD, parse_text(GOOD))  # under 150 words, and every other check passes
    assert score.total == 69
    # The cap is charged to the length check, so the checks still add up to the total.
    assert sum(c.points for c in score.checks) == 69


def test_the_cap_ends_once_the_resume_is_long_enough() -> None:
    longer = GOOD + "\n".join("• Improved 3 reports with the analytics team" for _ in range(20))
    assert 150 <= len(longer.split()) < 250
    assert score_resume(longer, parse_text(longer)).total == 95


def test_the_cap_leaves_a_low_score_alone() -> None:
    text = "Rohan Mehta\nrohan@example.com"
    score = score_resume(text, parse_text(text))
    assert score.total < 69 and check(text, "length")[0] == 0
