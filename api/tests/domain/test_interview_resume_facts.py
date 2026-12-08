from dataclasses import asdict, replace
from typing import Any

from slate.domain.interview import ResumeFacts, bounded_resume_facts
from slate.domain.resume import Education, Experience, ParsedResume, SectionPreview, parse_text
from slate.domain.skills import SkillEvidence

RAW = (
    "Asha Verma\n"
    "Skills: Python, Git, Excel\n"
    "Education\n"
    "B.Tech Computer Science, IIITM Gwalior, 2027\n"
    "Experience\n"
    "Data Analyst Intern at ExampleCo (3 months)\n"
    "Secret phone 98765 43210\n"
)
NO_PREVIEW = SectionPreview("not_recognized", ())


EMPTY = ParsedResume(None, (), (), (), (), NO_PREVIEW, NO_PREVIEW, "0" * 64)


def parsed(**fields: Any) -> ParsedResume:
    return replace(EMPTY, **fields)


def test_only_name_skills_education_and_experience_go_through() -> None:
    resume = parse_text(RAW)
    facts = bounded_resume_facts(resume)
    assert facts == ResumeFacts(
        name="Asha Verma",
        skills=("excel", "git", "python"),
        education=("B.TECH, IIITM Gwalior, 2027",),
        experience=("Analyst at ExampleCo (3 months)",),
    )
    # The section previews hold literal source lines; none of them, nor the raw text or its hash, pass.
    text = str(asdict(facts))
    assert "98765" not in text
    assert "source_text" not in text and "source_lines" not in text
    assert resume.source_sha256 not in text
    assert RAW not in text


def test_skill_evidence_is_read_by_skill_name() -> None:
    skills = (
        SkillEvidence("python", "skills_list", "Python"),
        SkillEvidence("Python", "known_phrase", "python"),
        SkillEvidence("docker", "user_statement", "I use Docker daily", "self_reported"),
    )
    assert bounded_resume_facts(parsed(skills=skills)).skills == ("python", "docker")


def test_education_and_experience_are_formatted_from_fields() -> None:
    facts = bounded_resume_facts(
        parsed(
            education=(Education("MCA", "", 2025), Education("BSC", "Delhi University", None)),
            experience=(Experience("Intern", "ExampleCo", 1), Experience("Developer", "", None)),
        )
    )
    assert facts.education == ("MCA, 2025", "BSC, Delhi University")
    assert facts.experience == ("Intern at ExampleCo (1 month)", "Developer")


def test_counts_and_lengths_are_capped() -> None:
    facts = bounded_resume_facts(
        parsed(
            name="N" * 500,
            skills=tuple(SkillEvidence(f"skill{i}", "skills_list", f"skill{i}") for i in range(100)),
            education=tuple(Education("BTECH", f"college {i} " + "E" * 1000, None) for i in range(20)),
            experience=tuple(Experience("Intern", f"job {i} " + "x" * 1000, None) for i in range(20)),
        )
    )
    assert facts.name is not None and len(facts.name) == 100
    assert len(facts.skills) == 30
    assert len(facts.education) == 5 and all(len(e) <= 200 for e in facts.education)
    assert len(facts.experience) == 8 and all(len(e) <= 240 for e in facts.experience)


def test_empty_resume_gives_empty_facts() -> None:
    assert bounded_resume_facts(parsed()) == ResumeFacts(name=None, skills=(), education=(), experience=())
    assert bounded_resume_facts(parsed(name="   ")).name is None
