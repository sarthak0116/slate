from collections import Counter

from slate.domain.rearrange import focus_skills, rearrange, sections
from slate.domain.resume import parse_text

SOURCE = """Priya Sharma
priya@example.com | Pune

EXPERIENCE
Analytics Intern, Northwind (6 months)
• Organised the intern townhall
• Made dashboards in Excel for the sales team
• Wrote SQL queries to track weekly sign-ups

PROJECTS
Poster series
• Designed posters in Figma
Rainfall analysis
• Cleaned rainfall data with Python and pandas

EDUCATION
B.Tech Computer Science, 2026

SKILLS
Java, Figma, Python, Public speaking, SQL, Excel
"""


def lines(text: str) -> list[str]:
    return [line.strip() for line in text.splitlines() if line.strip()]


def items(text: str) -> Counter[str]:
    """Every word of the text, so a reordered skills list still counts as the same content."""
    return Counter(word.strip(",") for word in text.split())


def test_focus_skills_are_the_resume_skills_the_job_names_in_the_jobs_order() -> None:
    parsed = parse_text(SOURCE)
    assert focus_skills(parsed, "We want SQL, Tableau, Excel and Python.") == ["sql", "excel", "python"]


def test_sections_split_on_headings_and_keep_the_header_first() -> None:
    found = sections(SOURCE)
    assert [s.heading for s in found] == [None, "EXPERIENCE", "PROJECTS", "EDUCATION", "SKILLS"]
    assert found[0].lines == ("Priya Sharma", "priya@example.com | Pune")


def test_rearranging_keeps_every_word_and_adds_none() -> None:
    out = rearrange(SOURCE, ["sql", "excel", "python"])
    assert items(out) == items(SOURCE)


def test_skills_section_moves_under_the_header_with_the_focus_skills_first() -> None:
    out = lines(rearrange(SOURCE, ["sql", "excel", "python"]))
    assert out[:4] == [
        "Priya Sharma",
        "priya@example.com | Pune",
        "SKILLS",
        "SQL, Excel, Python, Java, Figma, Public speaking",
    ]


def test_bullets_that_name_focus_skills_lead_their_entry() -> None:
    out = lines(rearrange(SOURCE, ["sql", "excel", "python"]))
    start = out.index("Analytics Intern, Northwind (6 months)")
    assert out[start + 1 : start + 4] == [
        "• Made dashboards in Excel for the sales team",
        "• Wrote SQL queries to track weekly sign-ups",
        "• Organised the intern townhall",
    ]


def test_projects_that_use_focus_skills_come_first_but_jobs_keep_their_dates_order() -> None:
    out = lines(rearrange(SOURCE, ["python"]))
    assert out.index("Rainfall analysis") < out.index("Poster series")
    two_jobs = "EXPERIENCE\nIntern, A (2 months)\n• Did Figma\nIntern, B (2 months)\n• Did Python\n"
    assert lines(rearrange(two_jobs, ["python"])) == lines(two_jobs)


def test_sections_with_focus_skills_come_before_sections_without() -> None:
    out = lines(rearrange(SOURCE, ["python"]))
    assert out.index("PROJECTS") < out.index("EXPERIENCE")
    assert out.index("EXPERIENCE") < out.index("EDUCATION")


def test_inline_skills_heading_keeps_its_label() -> None:
    out = lines(rearrange("Asha\nSkills: Git, Excel, Python\n", ["python"]))
    assert out == ["Asha", "Skills: Python, Git, Excel"]


def test_no_focus_skills_leaves_the_order_alone() -> None:
    assert lines(rearrange(SOURCE, [])) == lines(SOURCE)


def test_same_input_same_output() -> None:
    assert rearrange(SOURCE, ["sql"]) == rearrange(SOURCE, ["sql"])


def test_rearranged_draft_does_not_flag_the_resumes_own_lines() -> None:
    import hashlib
    import uuid

    from slate.domain.drafts import ResumeVersion, TargetContext, new_version, rearranged_draft

    source = SOURCE.replace("Cleaned rainfall data", "Cleaned ten years of rainfall data")
    resume = ResumeVersion(uuid.uuid4(), source, parse_text(source))
    raw = "We want SQL and Python."
    target = TargetContext(uuid.uuid4(), "Analyst", "Acme", raw, hashlib.sha256(raw.encode()).hexdigest())
    draft = rearranged_draft(resume, target)
    assert draft.violations == ()
    # A line the person changes is checked again: a new claim does not pass because the old one did.
    changed = draft.tailored_resume.replace("ten years of", "twelve years of")
    edited = new_version(draft, changed, draft.cover_note, resume, target, draft.id)
    assert [v.code for v in edited.violations] == ["experience_exceeds_resume"]
