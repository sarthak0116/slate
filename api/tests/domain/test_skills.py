import pytest

from slate.domain.skills import KNOWN_SKILLS, canonical_skill, extract_skills, find_known_skills, normalize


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
    ],
)
def test_aliases_line_wraps_spelling_and_boundaries(text: str, expected: set[str]) -> None:
    assert {e.skill for e in find_known_skills(text)} == expected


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
