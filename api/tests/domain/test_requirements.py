import time

from slate.domain.requirements import Requirement, Requirements, from_json, requirements_by_rules, to_json

AMAZON = (
    "Description\nBuild things at scale.\n"
    "Basic Qualifications\n- 1+ years of non-internship professional software development experience\n"
    "- Bachelor's degree in Computer Science\n- Programming in Java or Python\n"
    "Preferred Qualifications\n- AWS experience\n- Masters degree\n"
)


def test_rules_split_by_headings() -> None:
    r = requirements_by_rules(AMAZON)
    assert [(i.kind, i.text) for i in r.items] == [
        ("minimum", "1+ years of non-internship professional software development experience"),
        ("minimum", "Bachelor's degree in Computer Science"),
        ("minimum", "Programming in Java or Python"),
        ("preferred", "AWS experience"),
        ("preferred", "Masters degree"),
    ]
    assert r.years_min == 1 and r.degree == "bachelor" and r.by == "rules"
    assert r.items[2].skills == ("java", "python") and r.items[3].skills == ("aws",)
    assert all(i.quote in AMAZON for i in r.items)


def test_google_and_workday_headings() -> None:
    text = (
        "Minimum qualifications:\nBachelor's degree or equivalent practical experience.\n"
        "Experience with SQL.\nPreferred qualifications:\nExperience with Tableau.\n"
        "About the job\nFun team.\n"
        "What we need to see:\nGit.\nWays to stand out:\nDocker.\n"
    )
    r = requirements_by_rules(text)
    assert [(i.kind, i.skills) for i in r.items] == [
        ("minimum", ()),
        ("minimum", ("sql",)),
        ("preferred", ("tableau",)),
        ("minimum", ("git",)),
        ("preferred", ("docker",)),
    ]


def test_rules_without_headings_every_skill_is_minimum() -> None:
    r = requirements_by_rules("We use Python daily.\nSQL is a plus.\nFresh graduates, 0-1 years experience.")
    assert [(i.kind, i.skills) for i in r.items] == [("minimum", ("python",)), ("minimum", ("sql",))]
    assert r.years_min == 0 and r.degree is None


def test_years_take_the_highest_minimum_bar() -> None:
    r = requirements_by_rules(
        "Basic Qualifications\n- 3+ years of coding experience\n- 2+ years of design experience\n"
    )
    assert r.years_min == 3


def test_years_need_the_word_experience_on_the_line() -> None:
    assert (
        requirements_by_rules("Basic Qualifications\n- Company with 25 years of history\n").years_min is None
    )


def test_json_round_trip() -> None:
    r = Requirements(
        (Requirement("minimum", "SQL", "SQL", ("sql",)),), years_min=2, degree="master", by="model"
    )
    assert from_json(to_json(r)) == r


def test_hostile_text_is_fast() -> None:
    start = time.perf_counter()
    requirements_by_rules("Basic Qualifications\n" + "1- " * 70_000)
    assert time.perf_counter() - start < 0.5


def test_content_lines_starting_like_headings_stay_content() -> None:
    r = requirements_by_rules(
        "Basic Qualifications\n- Team player who loves challenges\n- Our stack is Python\n"
        "Key Responsibilities\n- Ship features\n"
    )
    assert [i.text for i in r.items] == ["Team player who loves challenges", "Our stack is Python"]
