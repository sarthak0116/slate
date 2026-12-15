import uuid

from slate.domain.fit_check import NOTE, FitCheck, check_fit
from slate.domain.jobs import Listing
from slate.domain.requirements import Requirement, Requirements, requirements_by_rules
from slate.domain.resume import parse_text
from slate.domain.roadmap import load_learning
from slate.domain.skills import skills_section_lines

RESUME = """Asha Verma
Skills: Python, SQL, AWS
Experience
Software Intern, Acme (8 months)
- Built REST APIs in Python
Data Intern, Beta (6 months)
- Wrote SQL reports
Education
B.Tech CSE, IIITM Gwalior, 2027
"""
LEARNING = load_learning()


def check(
    posting: str, resume: str = RESUME, listings: tuple[tuple[uuid.UUID, Listing], ...] = ()
) -> FitCheck:
    return check_fit(parse_text(resume), resume, requirements_by_rules(posting), listings, LEARNING)


def stored(title: str, skills: list[str]) -> tuple[uuid.UUID, Listing]:
    return uuid.uuid4(), Listing(
        "lever:x", title, title, "Acme", "Pune", None, "https://e.com", tuple(skills)
    )


def test_skills_section_lines() -> None:
    assert skills_section_lines(RESUME) == {1}
    assert skills_section_lines("Technical Skills\n- Python\n- SQL\nExperience\nIntern\n") == {0, 1, 2}


def test_years_missing_is_not_yet() -> None:
    fit = check("Basic Qualifications\n- 2+ years of professional experience\n- Python\n")
    assert fit.verdict == "not_yet"
    assert fit.holding_back is not None and fit.holding_back.startswith(
        '"2+ years of professional experience"'
    )
    assert "14 months" in fit.holding_back


def test_internship_months_count_toward_years() -> None:
    fit = check("Basic Qualifications\n- 1+ years of experience\n- Python\n")
    assert fit.verdict != "not_yet" and fit.minimum_met == 2


def test_degree_missing_is_not_yet() -> None:
    resume = RESUME.replace("B.Tech CSE, IIITM Gwalior, 2027", "Class XII, DPS, 2023")
    fit = check("Minimum qualifications:\n- Bachelor's degree in Computer Science\n- Python\n", resume)
    assert fit.verdict == "not_yet"


def test_over_half_minimum_missing_is_not_yet() -> None:
    assert check("Basic Qualifications\n- Java\n- React\n- Python\n").verdict == "not_yet"


def test_one_or_two_minimum_missing_is_stretch() -> None:
    fit = check("Basic Qualifications\n- Python\n- SQL\n- Docker\n")
    assert fit.verdict == "stretch" and (fit.minimum_met, fit.minimum_total) == (2, 3)
    assert fit.holding_back is not None and "docker" in fit.holding_back


def test_all_minimum_half_preferred_is_strong_fit() -> None:
    fit = check("Basic Qualifications\n- Python\nPreferred Qualifications\n- SQL\n- Docker\n")
    assert fit.verdict == "strong_fit" and (fit.preferred_met, fit.preferred_total) == (1, 2)


def test_all_minimum_less_than_half_preferred_is_worth_applying() -> None:
    fit = check("Basic Qualifications\n- Python\nPreferred Qualifications\n- Docker\n- Java\n- SQL\n")
    assert fit.verdict == "worth_applying" and fit.holding_back is None


def test_skills_list_only_is_unproven_and_counts_as_met() -> None:
    fit = check("Basic Qualifications\n- AWS\n- Python\n")
    marks = {c.requirement.text: c.mark for c in fit.checked}
    assert marks == {"AWS": "unproven", "Python": "met"}
    assert fit.verdict in ("worth_applying", "strong_fit")
    assert fit.fixes[0].kind == "resume_fix" and "aws" in fit.fixes[0].title.lower()


def test_met_carries_the_proving_resume_line() -> None:
    fit = check("Basic Qualifications\n- Python\n")
    assert fit.checked[0].resume_evidence == "- Built REST APIs in Python"


def test_unknown_items_are_not_counted() -> None:
    fit = check("Basic Qualifications\n- Team player who loves challenges\n- Python\n")
    assert [c.mark for c in fit.checked] == ["unknown", "met"]
    assert (fit.minimum_met, fit.minimum_total) == (1, 1)


def test_holding_back_order_years_then_degree_then_skills() -> None:
    resume = RESUME.replace("B.Tech CSE, IIITM Gwalior, 2027", "Class XII, DPS, 2023")
    posting = "Basic Qualifications\n- Docker\n- Bachelor's degree\n- 3+ years of experience\n"
    fit = check(posting, resume)
    assert fit.holding_back is not None and fit.holding_back.startswith('"3+ years of experience"')


def test_fixes_order_and_cap_6() -> None:
    posting = (
        "Basic Qualifications\n- AWS\n- Docker\n- Java\n"
        "Preferred Qualifications\n- React\n- TypeScript\n- Tableau\n- Figma\n"
    )
    listings = (
        stored("Python Intern", ["python"]),
        stored("SQL Intern", ["sql"]),
        stored("Go Intern", ["go"]),
    )
    fit = check(posting, listings=listings)
    kinds = [f.kind for f in fit.fixes]
    assert len(fit.fixes) <= 6 and kinds[0] == "resume_fix"
    assert kinds == sorted(kinds, key=["resume_fix", "learn", "apply"].index)
    learn = [f for f in fit.fixes if f.kind == "learn"]
    assert "docker" in (learn[0].title + learn[0].detail).lower()


def test_apply_fix_lists_up_to_3_listings_fully_met() -> None:
    listings = tuple(stored(f"Intern {i}", ["python"]) for i in range(5)) + (stored("Go Intern", ["go"]),)
    fit = check("Basic Qualifications\n- Python\n", listings=listings)
    apply = [f for f in fit.fixes if f.kind == "apply"]
    assert len(apply) == 3 and all(f.job_id is not None for f in apply)


def test_same_input_same_output() -> None:
    posting = "Basic Qualifications\n- Python\n- Docker\nPreferred Qualifications\n- SQL\n"
    assert check(posting) == check(posting)


def test_note_is_the_honesty_line() -> None:
    assert NOTE.startswith(
        "This is a fit check against the posting's own requirements, not a hiring prediction."
    )


def test_model_requirement_without_skills_or_years_is_unknown() -> None:
    req = Requirements((Requirement("minimum", "Team player", "Team player", ()),), None, None, "model")
    fit = check_fit(parse_text(RESUME), RESUME, req, (), LEARNING)
    assert fit.checked[0].mark == "unknown" and fit.minimum_total == 0 and fit.verdict == "unclear"


def test_or_lists_need_only_one_skill() -> None:
    fit = check("Basic Qualifications\n- Programming in Java, C++ or Python\n- Docker and Python\n")
    assert [c.mark for c in fit.checked] == ["met", "missing"]


def test_unproven_or_list_suggests_proving_only_listed_skills() -> None:
    fit = check("Basic Qualifications\n- Experience with AWS or Docker\n")
    assert fit.checked[0].mark == "unproven"
    assert [f.title for f in fit.fixes if f.kind == "resume_fix"] == ["Prove aws"]


def test_learn_fix_wording_when_no_other_role_asks() -> None:
    fit = check("Basic Qualifications\n- Python\n- Docker\n")
    (learn,) = [f for f in fit.fixes if f.kind == "learn"]
    assert learn.detail == "Required here. No other role in Slate asks for it yet."


def test_nothing_checkable_is_unclear_not_a_fit() -> None:
    fit = check("A friendly team. Apply soon.")
    assert (fit.verdict, fit.minimum_total, fit.preferred_total) == ("unclear", 0, 0)


def test_no_minimum_items_is_never_strong_fit() -> None:
    fit = check("Preferred Qualifications\n- Python\n- SQL\n")
    assert fit.minimum_total == 0 and fit.verdict == "worth_applying"
