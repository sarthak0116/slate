import pytest

from slate.domain.skills import (
    KNOWN_SKILLS,
    canonical_skill,
    evidence_lines,
    extract_skills,
    find_known_skills,
    normalize,
)


def test_normalize_ignores_case_and_whitespace() -> None:
    assert normalize("  Customer\n\tSERVICE Skills ") == "customer service skills"
    assert normalize("Problem‑solving") == "problem-solving"


@pytest.mark.parametrize(
    "text, expected",
    [
        ("CUSTOMER\nSERVICE and cash handling", {"customer service", "cash handling"}),
        ("Problem‑solving; organizational skills; teamwork", {"problem solving", "organisation", "teamwork"}),
        ("Postgres, React.js, C++ and Amazon Web Services", {"postgresql", "react", "c++", "aws"}),
        ("GitHub, JavaScript and cashiering", {"javascript"}),
        ("Maths, English, Business Management, Sport", set()),
        (
            "Go, Kubernetes, MongoDB, Node.js, Kafka and Python required",
            {"go", "kubernetes", "mongodb", "node.js", "kafka", "python"},
        ),
        (
            "HTML5, Angular, Power BI, C#, C/C++, Linux, Python or R, GCP",
            {"html", "angular", "power bi", "c#", "c", "c++", "linux", "python", "r", "google cloud"},
        ),
    ],
)
def test_aliases_line_wraps_spelling_and_boundaries(text: str, expected: set[str]) -> None:
    assert {e.skill for e in find_known_skills(text)} == expected


@pytest.mark.parametrize(
    "text",
    [
        "You will excel at building relationships and react quickly to change.",
        "Excel in a fast-paced environment.",
        "The ability to excel under pressure.",
        "You react to problems before they grow.",
        "Be ready to go, always on the go.",
        "Grade C, plan B and R & D work.",
    ],
)
def test_everyday_words_are_not_skills(text: str) -> None:
    assert find_known_skills(text) == []


@pytest.mark.parametrize(
    "text, skill",
    [
        ("Reports in Excel and Tableau", "excel"),
        ("Moved the app from Angular to React.", "react"),
        ("Built it with React", "react"),
        ("Services in Golang", "go"),
        ("Skills: Go", "go"),
        ("Skills: C, Python", "c"),
        ("Java, Ruby, C, C++ or Perl", "c"),
        ("Skills: R", "r"),
    ],
)
def test_the_same_words_count_when_they_name_a_skill(text: str, skill: str) -> None:
    assert skill in {e.skill for e in extract_skills(text)[0]}


def test_known_phrase_evidence_records_source_and_matched_text() -> None:
    [evidence] = find_known_skills("Built APIs with Postgres")
    assert evidence.skill == "postgresql"
    assert evidence.source == "known_phrase"
    assert evidence.evidence == "postgres"
    assert "postgresql" in KNOWN_SKILLS


def test_canonical_skill_maps_whole_aliases_only() -> None:
    assert canonical_skill("React.js") == "react"
    assert canonical_skill("Wound Care") == "wound care"
    assert canonical_skill("I use SQL every day") is None


def test_explicit_list_items_are_skills_list_evidence() -> None:
    skills, uncertain = extract_skills("Skills: wound care, Python")
    by_skill = {e.skill: e for e in skills}
    assert by_skill["wound care"].source == "skills_list"
    assert by_skill["wound care"].evidence == "wound care"
    assert by_skill["python"].source == "known_phrase"
    assert uncertain == []


@pytest.mark.parametrize("text, skill", [("learning Docker", "docker"), ("no SQL experience", "sql")])
def test_spec_negated_and_aspirational_examples_are_uncertain(text: str, skill: str) -> None:
    skills, uncertain = extract_skills(text)
    assert skill not in {e.skill for e in skills}
    assert skill in {u.skill for u in uncertain}


@pytest.mark.parametrize(
    "text",
    [
        "I don't know Docker.",
        "I don’t know Docker.",
        "I cannot use Docker yet.",
        "Planning to use Docker next year.",
        "I plan to try Docker.",
        "Exploring Docker on weekends.",
        "Studying Docker.",
        "Hoping to use Docker at work.",
        "Skills I want to learn:\n- Docker",
        "Currently learning:\n- Docker",
        "Skills: Python\nCurrently learning:\n- Git\n- Docker",
    ],
)
def test_contracted_planned_and_learning_mentions_are_uncertain(text: str) -> None:
    skills, uncertain = extract_skills(text)
    assert "docker" not in {e.skill for e in skills}
    assert "docker" in {u.skill for u in uncertain}


def test_uncertain_heading_block_ends_at_a_blank_line_or_heading() -> None:
    skills, _ = extract_skills("Currently learning:\n- Docker\n\nUsed Git daily.")
    assert {e.skill for e in skills} == {"git"}
    skills, _ = extract_skills("Currently learning:\n- Docker\nExperience\nUsed Git daily.")
    assert {e.skill for e in skills} == {"git"}


def test_heading_with_words_before_its_colon_does_not_open_a_skills_list() -> None:
    skills, _ = extract_skills("Skills I want to learn:\n- wound care")
    assert "wound care" not in {e.skill for e in skills}


def test_listed_skill_is_not_confirmed_by_a_longer_word() -> None:
    skills, uncertain = extract_skills("Skills: Java, no experience\nJavaScript: daily use")
    assert {e.skill for e in skills} == {"javascript"}
    assert "java" in {u.skill for u in uncertain}


def test_evidence_lines_finds_whole_phrases_on_stored_lines() -> None:
    text = "PostgreSQL and C++\r\nSQL, C\n  CUSTOMER\u00a0Service  \n(Tip: list Git)\n"
    assert evidence_lines(
        text, ["sql", "c", "c++", "customer service", "git", "docker", "", "customer\nservice"]
    ) == [
        1,
        1,
        0,
        2,
        3,
        None,
        None,
        2,
    ]


def test_inline_skills_list_ends_at_its_line() -> None:
    skills, _ = extract_skills("Skills: Python, SQL\nB.Tech CSE, IIITM Gwalior, 2027")
    assert {e.skill for e in skills} == {"python", "sql"}


def test_inline_skills_list_wrapped_after_a_separator_continues() -> None:
    skills, _ = extract_skills("Skills: Python, SQL,\nwound care, Excel\nB.Tech CSE, IIITM Gwalior")
    assert {e.skill for e in skills} == {"python", "sql", "wound care", "excel"}


def test_skills_block_under_a_bare_heading_keeps_comma_lines() -> None:
    skills, _ = extract_skills("Skills:\nPython, SQL\nwound care, Excel")
    assert {e.skill for e in skills} == {"python", "sql", "wound care", "excel"}
