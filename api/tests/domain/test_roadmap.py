from slate.domain.jobs import Listing
from slate.domain.roadmap import LearningStep, Resource, build_roadmap, load_learning
from tests.listings import sample_listings

LISTINGS = sample_listings()
LEARNING = load_learning()


def listing(source_id: str, skills: list[str], title: str = "Analyst") -> Listing:
    return Listing("test", source_id, title, "Acme", "Pune", None, "https://example.com", tuple(skills))


def test_milestones_are_gaps_ordered_by_demand_then_skill() -> None:
    milestones = build_roadmap(["python", "git"], LISTINGS, LEARNING)
    assert [m.skill for m in milestones][:3] == ["sql", "excel", "statistics"]
    assert [(m.demand, m.of) for m in milestones][:2] == [(3, 5), (2, 5)]


def test_milestone_carries_learning_step_and_evidence() -> None:
    first = build_roadmap(["python", "sql", "statistics", "git"], LISTINGS, LEARNING)[0]
    assert first.skill == "excel"
    assert first.title == "Excel for analysis"
    assert first.eta_weeks == 1
    assert first.resources == (
        Resource("Microsoft Excel help & learning", "https://support.microsoft.com/en-us/excel"),
    )
    assert first.why == "excel appears in 2 of 5 roles in view but is not on your resume."


def test_resume_skills_match_ignoring_case_and_whitespace() -> None:
    listings = (listing("1", ["SQL", "Python"]), listing("2", ["sql "]))
    milestones = build_roadmap([" PYTHON "], listings, LEARNING)
    assert [(m.skill, m.demand, m.of) for m in milestones] == [("sql", 2, 2)]


def test_skills_normalize_like_the_skill_catalog() -> None:
    assert build_roadmap(["ci-cd"], (listing("1", ["CI–CD"]),), LEARNING) == ()


def test_skill_repeated_in_one_listing_counts_once() -> None:
    listings = (listing("1", ["excel", "Excel", "excel"]), listing("2", ["sql"]), listing("3", ["sql"]))
    assert [m.skill for m in build_roadmap([], listings, LEARNING)] == ["sql", "excel"]


def test_no_gaps_and_no_listings_give_no_milestones() -> None:
    assert build_roadmap(["sql"], (listing("1", ["sql"]),), LEARNING) == ()
    assert build_roadmap(["sql"], (), LEARNING) == ()


def test_listing_naming_no_skills_is_fine() -> None:
    listings = (listing("1", []), listing("2", ["sql"]))
    assert [(m.skill, m.demand, m.of) for m in build_roadmap([], listings, LEARNING)] == [("sql", 1, 2)]


def test_skill_without_learning_step_gets_a_plain_milestone() -> None:
    milestones = build_roadmap([], (listing("1", ["Looker"]),), {})
    assert [(m.skill, m.title, m.resources, m.eta_weeks) for m in milestones] == [
        ("looker", "Learn looker", (), 2)
    ]


def test_focus_limits_to_that_roles_gaps_but_counts_demand_across_all() -> None:
    focus = listing("1", ["sql", "tableau"])
    listings = (focus, listing("2", ["sql", "excel"]), listing("3", ["excel"]))
    milestones = build_roadmap([], listings, LEARNING, focus=focus)
    assert [(m.skill, m.demand, m.of) for m in milestones] == [("sql", 2, 3), ("tableau", 1, 3)]


def test_same_input_same_output_regardless_of_listing_order() -> None:
    first = build_roadmap(["git"], LISTINGS, LEARNING)
    assert first == build_roadmap(["git"], tuple(reversed(LISTINGS)), LEARNING)


def test_learning_keys_are_normalized() -> None:
    assert all(isinstance(step, LearningStep) for step in LEARNING.values())
    assert "sql" in LEARNING and "excel" in LEARNING
