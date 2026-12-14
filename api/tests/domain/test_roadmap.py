import pytest

from slate.domain.jobs import JobsError, Listing
from slate.domain.roadmap import LearningStep, Resource, build_roadmap, load_learning
from tests.listings import sample_listings

LISTINGS = sample_listings()
LEARNING = load_learning()


def listing(source_id: str, title: str, skills: list[str]) -> Listing:
    return Listing("test", source_id, title, "Acme", "Pune", None, "https://example.com", tuple(skills))


def test_milestones_are_gaps_ordered_by_demand_then_skill() -> None:
    milestones = build_roadmap(["python", "git"], "Analyst", LISTINGS, LEARNING)
    assert [m.skill for m in milestones] == ["excel", "sql", "communication", "statistics", "tableau"]


def test_equal_demand_breaks_ties_alphabetically() -> None:
    milestones = build_roadmap([], "Machine Learning Engineer", LISTINGS, LEARNING)
    assert [m.skill for m in milestones] == ["python", "pytorch", "sql", "statistics"]
    assert all(m.resources and m.eta_weeks >= 1 for m in milestones)


def test_milestone_carries_learning_step_and_listing_evidence() -> None:
    first = build_roadmap(["python", "git"], "Data Analyst", LISTINGS, LEARNING)[0]
    assert first.skill == "excel"
    assert first.title == "Excel for analysis"
    assert first.eta_weeks == 1
    assert first.resources == (
        Resource("Microsoft Excel help & learning", "https://support.microsoft.com/en-us/excel"),
    )
    assert first.why == "excel appears in 1 of 1 Data Analyst listings but is not on your resume."


def test_resume_skills_match_ignoring_case_and_whitespace() -> None:
    listings = (listing("1", "Data Analyst", ["SQL", "Python"]), listing("2", "Data Analyst", ["sql "]))
    milestones = build_roadmap([" PYTHON "], "data  analyst", listings, LEARNING)
    assert [(m.skill, m.why) for m in milestones] == [
        ("sql", "sql appears in 2 of 2 data analyst listings but is not on your resume.")
    ]


def test_skills_normalize_like_the_skill_catalog() -> None:
    listings = (listing("1", "Data Analyst", ["CI\u2013CD"]),)
    assert build_roadmap(["ci-cd"], "Data Analyst", listings, LEARNING) == ()


def test_skill_repeated_in_one_listing_counts_once() -> None:
    listings = (
        listing("1", "Analyst", ["excel", "Excel", "excel"]),
        listing("2", "Analyst", ["sql"]),
        listing("3", "Analyst", ["sql"]),
    )
    assert [m.skill for m in build_roadmap([], "Analyst", listings, LEARNING)] == ["sql", "excel"]


def test_no_gaps_gives_no_milestones() -> None:
    skills = ["python", "pytorch", "statistics", "sql"]
    assert build_roadmap(skills, "Machine Learning Engineer", LISTINGS, LEARNING) == ()


def test_skill_without_learning_step_gets_a_plain_milestone() -> None:
    milestones = build_roadmap([], "Analyst", (listing("1", "Analyst", ["Looker"]),), {})
    assert [(m.skill, m.title, m.resources, m.eta_weeks) for m in milestones] == [
        ("looker", "Learn looker", (), 2)
    ]


def test_same_input_same_output_regardless_of_listing_order() -> None:
    first = build_roadmap(["git"], "Analyst", LISTINGS, LEARNING)
    assert first == build_roadmap(["git"], "Analyst", tuple(reversed(LISTINGS)), LEARNING)


def test_role_matches_whole_title_tokens_only() -> None:
    listings = (listing("1", "Retail Analyst", ["excel"]),)
    with pytest.raises(JobsError) as err:
        build_roadmap([], "AI", listings, LEARNING)
    assert err.value.code == "role_unknown"
    assert [m.skill for m in build_roadmap([], "analyst", listings, LEARNING)] == ["excel"]


@pytest.mark.parametrize("role", ["Underwater Basket Weaver", "", "   "])
def test_unknown_role_raises_role_unknown(role: str) -> None:
    with pytest.raises(JobsError) as err:
        build_roadmap(["python"], role, LISTINGS, LEARNING)
    assert err.value.code == "role_unknown"
    assert err.value.message == "No listings match that target role."


def test_every_sample_listing_skill_has_a_learning_step_with_a_resource() -> None:
    for skill in {s for item in LISTINGS for s in item.skills}:
        step = LEARNING[skill]
        assert step.title
        assert step.resources
        assert step.eta_weeks >= 1


def test_every_resource_has_a_link_or_is_a_practice_action() -> None:
    for skill, step in LEARNING.items():
        assert isinstance(step, LearningStep)
        for resource in step.resources:
            ok = resource.url is not None and resource.url.startswith("https://")
            assert ok or resource.label.startswith("Practice:"), f"{skill}: {resource}"
