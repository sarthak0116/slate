import hashlib
import time

import pytest

from slate.domain.resume import (
    MAX_RESUME_CHARS,
    Education,
    Experience,
    ResumeError,
    find_skills,
    parse_text,
    qualification_lines,
    total_experience_months,
)
from slate.domain.skills import normalize

RETAIL = """Alex Example
Career Objective
Seeking customer service work in a sports retail environment.
(Tip: List Python and SQL only if you have used them. Include qualifications
(bachelor or master) if relevant.)
Key Skills
Customer service demonstrated by serving visitors in a club canteen.
Numeracy skills for cash handling tasks.
Highly developed communications skills.
Strong ability to work as part of a team.
Demonstrated organisation skills through completing assignments on time.
Able to take responsibility and solve problems.
Education
Community Secondary College - Year 11
Work Experience
Customer service volunteer at a club canteen.
Handled cash including operating a cash register.
Leadership Roles
Assistant Coach for junior players.
"""
RETAIL_SKILLS = {
    "customer service",
    "cash handling",
    "numeracy",
    "communication",
    "teamwork",
    "organisation",
    "responsibility",
    "problem solving",
    "leadership",
    "coaching",
}


def degree_evidence(text: str) -> str:
    return normalize("\n".join(qualification_lines(text)))


# Header and name candidate


@pytest.mark.parametrize("header", ["RESUME", "Résumé", "Curriculum Vitae", "CV", "Bio-data"])
def test_document_title_is_not_candidate_name(header: str) -> None:
    assert parse_text(header + "\nAlex Example\nSkills: Python, SQL").name == "Alex Example"


@pytest.mark.parametrize("name", ["Anne-Marie O'Neil", "José Silva", "李 明", "आरव सिंह", "A. Example"])
def test_name_header_supports_literal_non_latin_and_punctuation(name: str) -> None:
    assert parse_text("CV\nFull name: " + name + "\nSkills: Python").name == name


def test_contact_before_name_and_explicit_name_label() -> None:
    parsed = parse_text(
        "RESUME\nEmail: alex@example.com\n+91 90000 00000\nName: Alex Example\nSkills: Python"
    )
    assert parsed.name == "Alex Example"


@pytest.mark.parametrize(
    "body",
    [
        "Skills\nPython\nSQL",
        "Education\nExample College",
        "Career Objective\nSeeking a new role",
        "42 Example Street\nAlex Example",
    ],
)
def test_does_not_hunt_beyond_first_content_for_a_person(body: str) -> None:
    assert parse_text("RESUME\n" + body).name is None


@pytest.mark.parametrize(
    "heading", ["Compétences", "कौशल", "技能", "Formation", "शिक्षा", "教育", "Expérience", "अनुभव", "工作经历"]
)
def test_localized_section_is_not_name_after_title(heading: str) -> None:
    assert parse_text("CV\n" + heading + "\nCommunity support service").name is None


# Skills lists


@pytest.mark.parametrize(
    "heading, items",
    [
        ("Skills", ["Wound care", "Medication administration", "Patient assessment"]),
        ("Technical Skills", ["Kubernetes", "Terraform", "Rust"]),
        ("Compétences", ["soins infirmiers", "gestion des stocks"]),
        ("कौशल", ["ग्राहक सेवा", "लेखा"]),
        ("技能", ["客户服务", "库存管理"]),
    ],
)
def test_plain_list_visible_for_review_but_not_counted(heading: str, items: list[str]) -> None:
    parsed = parse_text("Alex Example\n" + heading + "\n" + "\n".join(items) + "\nEducation\nExample College")
    assert parsed.skills == ()
    candidates = {u.skill: u for u in parsed.uncertain_skills}
    assert set(candidates) == {x.casefold() for x in items}
    assert all(u.source == "skills_list" for u in candidates.values())
    assert all("not counted without review" in u.reason for u in candidates.values())


def test_bullet_prose_continuation_does_not_become_plain_list_candidates() -> None:
    parsed = parse_text(
        "Alex Example\nSkills\n• Communication skills shown by feedback from\nsupervisors\nteam members\n"
        "Education\nExample College"
    )
    assert parsed.uncertain_skills == ()


def test_single_plain_line_and_unknown_colon_heading_not_promoted() -> None:
    parsed = parse_text(
        "Alex Example\nSkills\nWound care\nAdditional information:\nCity Hospital\nCommunity School"
    )
    assert parsed.skills == () and parsed.uncertain_skills == ()


def test_known_positive_skill_remains_counted_alongside_review_candidates() -> None:
    parsed = parse_text("Alex Example\nSkills\nPython\nWound care\nInventory management")
    assert parsed.skill_names == ("python",)
    assert {u.skill for u in parsed.uncertain_skills} == {"wound care", "inventory management"}


def test_plain_candidates_bounded() -> None:
    parsed = parse_text("Alex Example\nSkills\n" + "\n".join("custom skill " + str(i) for i in range(90)))
    assert len(parsed.uncertain_skills) == 64


def test_retail_resume_is_not_collapsed_to_one_fixture_skill() -> None:
    parsed = parse_text(RETAIL)
    assert set(parsed.skill_names) == RETAIL_SKILLS
    assert all(e.evidence for e in parsed.skills)
    assert parsed.education == ()


@pytest.mark.parametrize(
    "heading, items",
    [
        ("Skills", ["wound care", "medication administration", "patient assessment"]),
        ("Technical Skills", ["Kubernetes", "Terraform", "Rust"]),
        ("Key Skills", ["welding", "CNC machining", "blueprint reading"]),
        ("Professional Skills", ["copyediting", "SEO", "storyboarding"]),
        ("Compétences", ["soins infirmiers", "gestion de stock"]),
        ("Habilidades", ["atención al cliente", "contabilidad"]),
        ("कौशल", ["ग्राहक सेवा", "लेखा"]),
        ("技能", ["客户服务", "库存管理"]),
    ],
)
def test_open_vocabulary_explicit_lists_are_not_tech_or_english_only(heading: str, items: list[str]) -> None:
    parsed = parse_text("Alex Example\n" + heading + ": " + ", ".join(items) + "\nEducation\nExample College")
    for item in items:
        assert item.casefold() in parsed.skill_names
    assert "example college" not in parsed.skill_names
    assert any(e.source == "skills_list" for e in parsed.skills)


def test_short_skill_bullets_and_section_boundaries() -> None:
    parsed = parse_text(
        "Alex Example\nSkills\n• wound care\n• medication administration\nExperience\nCity Hospital"
    )
    assert parsed.skill_names == ("medication administration", "wound care")


def test_prose_is_not_relabelled_as_arbitrary_skill() -> None:
    parsed = parse_text(
        "Alex Example\nSkills\nI am seeking a new role\n"
        "This is a long narrative sentence describing past work and not a skill\nEducation\nExample School"
    )
    assert parsed.skills == ()


def test_unknown_skill_values_are_bounded_and_drop_markup() -> None:
    text = "Alex Example\nSkills: <script>alert(1)</script>, " + ", ".join(
        f"custom skill {i}" for i in range(100)
    )
    parsed = parse_text(text)
    assert len(parsed.skills) <= 64
    assert not any("script" in x for x in parsed.skill_names)


def test_wrapped_skill_prose_does_not_turn_continuations_into_skills() -> None:
    parsed = parse_text(
        "Alex Example\nKey Skills\n• Numeracy skills for cash handling tasks proven by maths\nsubjects.\n"
        "• Communication skills shown by positive feedback from\n"
        "supervisors after completing work experience.\n"
        "• Ability to work as part of a team since the\nage of eight.\nEducation\nExample College"
    )
    assert set(parsed.skill_names) == {"cash handling", "numeracy", "communication", "teamwork"}


# Negated, aspirational and instructional mentions


@pytest.mark.parametrize(
    "sentence, skill",
    [
        ("No experience with SQL", "sql"),
        ("I have never used Python", "python"),
        ("I want to learn PostgreSQL", "postgresql"),
        ("Currently learning customer service", "customer service"),
        ("Seeking customer service work", "customer service"),
        ("Skills to learn:\nPython\nSQL", "python"),
        ("Job requirements:\nExcel and Tableau", "excel"),
        ("Skills: no wound care", "no wound care"),
    ],
)
def test_negative_aspirational_and_instructional_mentions_are_not_counted(sentence: str, skill: str) -> None:
    parsed = parse_text("Alex Example\n" + sentence)
    assert skill not in parsed.skill_names
    assert skill in [u.skill for u in parsed.uncertain_skills]
    assert all(u.reason for u in parsed.uncertain_skills)


def test_positive_evidence_elsewhere_can_support_an_aspirational_mention() -> None:
    parsed = parse_text(
        "Alex Example\nSeeking customer service work.\n"
        "Work Experience\nCustomer service volunteer at a canteen."
    )
    assert "customer service" in parsed.skill_names
    assert not any(u.skill == "customer service" for u in parsed.uncertain_skills)


def test_open_vocabulary_candidates_do_not_admit_denied_known_skills() -> None:
    parsed = parse_text("Alex Example\nSkills: wound care, Rust\nNo experience with SQL")
    assert "wound care" in parsed.skill_names
    assert "sql" not in parsed.skill_names
    assert "sql" in find_skills("Skills: SQL, wound care")
    assert find_skills("I use Postgres") == ["postgresql"]


def test_instructional_section_stops_at_real_skill_heading() -> None:
    parsed = parse_text(
        "Alex Example\nRequired Skills:\nPython, SQL\nSkills: cash handling\nEducation\nExample School"
    )
    assert parsed.skill_names == ("cash handling",)
    assert {u.skill for u in parsed.uncertain_skills} == {"python", "sql"}


# Template tips


def test_only_explicit_tip_notes_are_removed_from_parsing() -> None:
    parsed = parse_text("Alex Example\nSkills: Python (beginner), Git\n(Tip: Include SQL.)")
    assert parsed.skill_names == ("git", "python")
    # An unmatched parenthesis must not swallow the sections after it.
    assert "python" in parse_text("Alex Example\n(Tip: incomplete\nSkills: Python").skill_names


def test_find_skills_does_not_strip_tips_so_drafts_cannot_hide_claims() -> None:
    assert "customer service" in find_skills("(Tip: customer service)")


def test_tip_is_not_degree_evidence() -> None:
    assert "bachelor" not in degree_evidence(
        "Alex Example\nSkills: Python\n(Tip: Include Bachelor if appropriate.)"
    )


def test_nested_malformed_template_notes_do_not_hide_content() -> None:
    parsed = parse_text("Alex Example\n" + "(Tip: " * 3000 + "\nSkills: Python")
    assert "python" in parsed.skill_names


# Education and experience


@pytest.mark.parametrize(
    "line",
    [
        "No bachelor degree. I plan to pursue Master at Example University in 2027.",
        "I do not have a B.Tech qualification, Example College, 2026",
        "Seeking analyst at ExampleCo",
        "I want to become an engineer at ExampleCo",
        "Never worked as developer at ExampleCo (12 months)",
        "Instruction: Intern at ExampleCo (6 months)",
    ],
)
def test_ambiguous_line_is_not_structured_qualification(line: str) -> None:
    parsed = parse_text("Alex Example\n" + line + "\nSkills: Python, communication")
    assert parsed.education == () and parsed.experience == ()


ACTUAL_HISTORY = "Work Experience\nIntern at ActualCo (3 months)\nEducation\nB.Tech, Actual College, 2025"


@pytest.mark.parametrize(
    "heading",
    [
        "Career Objective",
        "Career Goals",
        "Learning Goals",
        "Job Requirements",
        "Required Qualifications",
        "Example Experience",
        "Instructions",
        "Tips",
    ],
)
def test_goal_or_instruction_section_does_not_promote_following_line(heading: str) -> None:
    text = (
        "Alex Example\n"
        + heading
        + "\nAnalyst at FutureCo (12 months)\nBachelor, Future College, 2027\n"
        + ACTUAL_HISTORY
    )
    parsed = parse_text(text)
    assert parsed.experience == (Experience(title="Intern", org="ActualCo", months=3),)
    assert parsed.education == (Education(degree="B.TECH", institute="Actual College, 2025", year=2025),)


def test_real_history_around_separate_uncertain_lines_survives() -> None:
    parsed = parse_text(
        "Alex Example\nEducation\nB.Tech, Actual College, 2025\nI want to pursue Master in 2027\n"
        "Work Experience\nIntern at ActualCo (3 months)\nNever developer at OtherCo\nSkills: Python"
    )
    assert len(parsed.education) == 1 and parsed.education[0].year == 2025
    assert parsed.experience == (Experience(title="Intern", org="ActualCo", months=3),)


@pytest.mark.parametrize(
    "source, degree",
    [
        ("No bachelor degree", "bachelor"),
        ("I want to pursue Master in 2027", "master"),
        ("Required Qualifications\nB.Tech", "b.tech"),
        ("Career Objective\nMBA", "mba"),
        ("I don't have a B.Tech yet", "b.tech"),
        ("I haven’t finished my Master", "master"),
        ("Cannot claim a bachelor degree", "bachelor"),
    ],
)
def test_degree_word_in_uncertain_source_is_not_qualification_evidence(source: str, degree: str) -> None:
    assert degree not in degree_evidence("Alex Example\n" + source + "\nSkills: Python, communication")


@pytest.mark.parametrize(
    "line",
    [
        "Pursuing B.Tech in CSE, Actual College, 2023-2027",
        "Currently studying B.Tech CSE at Actual College (2023-2027)",
    ],
)
def test_degree_in_progress_is_qualification_evidence(line: str) -> None:
    text = "Alex Example\nEducation\n" + line + "\nSkills: Python"
    assert "b.tech" in degree_evidence(text)
    assert len(parse_text(text).education) == 1


def test_positive_degree_mention_remains_qualification_evidence() -> None:
    assert "bachelor" in degree_evidence(
        "Alex Example\nEducation\nBachelor, Actual College, 2025\nSkills: Python"
    )


def test_user_statement_addendum_is_not_degree_evidence() -> None:
    text = (
        "Alex Example\nSkills: Python\nUser-provided skill statements (not independently verified)\nBachelor"
    )
    assert "bachelor" not in degree_evidence(text)


@pytest.mark.parametrize(
    "heading",
    [
        "Skills",
        "Key Skills",
        "Technical Skills",
        "Compétences",
        "कौशल",
        "技能",
        "Projects",
        "Personal Projects",
        "Academic Projects",
        "References",
        "Referees",
        "Interests",
        "Hobbies",
    ],
)
def test_non_history_degree_and_title_mentions_not_promoted(heading: str) -> None:
    text = (
        "Alex Example\n" + heading + "\nMaster data management\nDeveloper at Demo Company (2 months)\n"
        "Education\nB.Tech, Actual College, 2025\nWork Experience\nIntern at ActualCo (3 months)"
    )
    parsed = parse_text(text)
    assert parsed.education == (Education(degree="B.TECH", institute="Actual College, 2025", year=2025),)
    assert parsed.experience == (Experience(title="Intern", org="ActualCo", months=3),)
    assert "master" not in degree_evidence(text)


@pytest.mark.parametrize(
    "line",
    [
        "Skills: Master data management",
        "Projects: Developer at Demo Company (2 months)",
        "References：Engineer at ActualCo (12 months)",
    ],
)
def test_inline_non_history_sections_are_excluded(line: str) -> None:
    parsed = parse_text("Alex Example\n" + line)
    assert parsed.education == () and parsed.experience == ()


@pytest.mark.parametrize("heading", ["Formation", "Educación", "Ausbildung", "शिक्षा", "教育"])
def test_recognized_multilingual_education_resets_excluded_section(heading: str) -> None:
    parsed = parse_text(
        "Alex Example\nSkills\nMaster data management\n" + heading + "\nBachelor, Actual College, 2025"
    )
    assert [e.degree for e in parsed.education] == ["BACHELOR"]


def test_degree_substrings_in_company_or_verbs_are_not_credentials() -> None:
    parsed = parse_text(
        "Alex Example\nWork Experience\nCustomer support at Mastercard\n"
        "Mastering cash handling through practice"
    )
    assert parsed.education == ()


def test_total_experience_months_sums_known_durations() -> None:
    parsed = parse_text(
        "Alex Example\nWork Experience\nIntern at ActualCo (3 months)\nDeveloper at OtherCo (12 months)\n"
        "Analyst at ThirdCo"
    )
    assert [e.months for e in parsed.experience] == [3, 12, None]
    assert total_experience_months(parsed) == 15


# Literal section previews


@pytest.mark.parametrize("heading", ["Education", "Formation", "Educación", "Ausbildung", "शिक्षा", "教育"])
def test_literal_qualification_sections_never_invent_degrees(heading: str) -> None:
    parsed = parse_text("Alex Example\n" + heading + "\nCommunity School - Year 11\nSkills: wound care")
    assert parsed.education_preview.status == "source_section_needs_review"
    assert "Community School - Year 11" in parsed.education_preview.source_lines
    assert parsed.education == ()


def test_unrecognized_section_is_not_fabricated() -> None:
    parsed = parse_text(
        "Alex Example | Skills: wound care | Community School Year 11 | Volunteer at a garden"
    )
    assert parsed.education_preview.status == "not_recognized"
    assert parsed.experience_preview.status == "not_recognized"
    assert parsed.education_preview.source_lines == ()
    assert parsed.education == ()


def test_previews_are_bounded() -> None:
    parsed = parse_text("Alex Example\nWork Experience\n" + "\n".join("x" * 300 for _ in range(20)))
    assert len(parsed.experience_preview.source_lines) == 12
    assert all(len(line) == 240 for line in parsed.experience_preview.source_lines)


# Hash and limits


def test_source_sha256_is_the_hash_of_the_original_text() -> None:
    text = "Alex Example\nSkills: Python\n(Tip: Include SQL.)"
    assert parse_text(text).source_sha256 == hashlib.sha256(text.encode("utf-8")).hexdigest()


def test_text_limit() -> None:
    with pytest.raises(ResumeError, match="200,000") as caught:
        parse_text("x" * (MAX_RESUME_CHARS + 1))
    assert caught.value.code == "resume_too_long"


@pytest.mark.parametrize("text", ["", "   \n  ", "too short", "(Tip: Add your name and your skills here.)"])
def test_empty_or_tip_only_text_is_refused(text: str) -> None:
    with pytest.raises(ResumeError) as caught:
        parse_text(text)
    assert caught.value.code == "resume_too_short"
    assert caught.value.message


PATHOLOGICAL_LINES = [
    "Education" + " " * 150_000 + "x",
    "Skills" + " " * 150_000 + "x",
    "Intern at " + "at " * 50_000 + "!",
    "intern " * 21_000 + "!",
    "Intern at Acme" + " " * 150_000 + "!",
    "python " * 21_000,
]


def test_pathological_long_lines_parse_in_linear_time() -> None:
    assert all(len(line) >= 140_000 for line in PATHOLOGICAL_LINES)
    started = time.perf_counter()
    for line in PATHOLOGICAL_LINES:
        parse_text("Alex Example\n" + line)
    # The quadratic versions took minutes; 5 s leaves room for a busy CI runner.
    assert time.perf_counter() - started < 5.0


def test_huge_month_count_is_not_a_duration_and_does_not_crash() -> None:
    parsed = parse_text("Alex Example\nWork Experience\nIntern at Acme (" + "9" * 5_000 + " months)")
    assert all(e.months is None or e.months < 10_000 for e in parsed.experience)
    parsed = parse_text("Alex Example\nWork Experience\nIntern at Acme (9999 months)")
    assert [e.months for e in parsed.experience] == [9999]


def test_lone_surrogate_is_a_resume_error() -> None:
    with pytest.raises(ResumeError) as caught:
        parse_text("Jane\ud800 Python, SQL and Git")
    assert caught.value.code == "resume_unreadable"
    assert caught.value.message.endswith(".")


def test_null_character_is_a_resume_error() -> None:
    with pytest.raises(ResumeError) as caught:
        parse_text("Asha Verma\nSkills: Python, SQL\x00\n")
    assert caught.value.code == "resume_unreadable"
