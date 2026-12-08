from dataclasses import asdict

from slate.domain.interview import ResumeFacts, bounded_resume_facts

RAW = "Asha Verma\nB.Tech Computer Science, IIITM Gwalior, 2027\nSecret phone 98765 43210\n"


def test_only_name_skills_education_and_experience_go_through() -> None:
    facts = bounded_resume_facts(
        {
            "name": "  Asha   Verma ",
            "skills": ["Python", "python", " Git ", "Excel"],
            "education": ["B.Tech Computer Science, IIITM Gwalior, 2027"],
            "experience": ["Intern at ExampleCo (3 months)"],
            "sourceText": RAW,
            "sections": {"contact": "Secret phone 98765 43210"},
        }
    )
    assert facts == ResumeFacts(
        name="Asha Verma",
        skills=("Python", "Git", "Excel"),
        education=("B.Tech Computer Science, IIITM Gwalior, 2027",),
        experience=("Intern at ExampleCo (3 months)",),
    )
    assert "98765" not in str(asdict(facts))


def test_counts_and_lengths_are_capped() -> None:
    facts = bounded_resume_facts(
        {
            "name": "N" * 500,
            "skills": [f"skill{i}" for i in range(100)],
            "education": ["E" * 1000] * 3 + [f"degree {i}" for i in range(20)],
            "experience": [f"job {i} " + "x" * 1000 for i in range(20)],
        }
    )
    assert facts.name is not None and len(facts.name) == 100
    assert len(facts.skills) == 30
    assert len(facts.education) == 5 and all(len(e) <= 200 for e in facts.education)
    assert len(facts.experience) == 8 and all(len(e) <= 240 for e in facts.experience)


def test_missing_or_malformed_fields_are_dropped() -> None:
    facts = bounded_resume_facts(
        {"name": 42, "skills": "python", "education": [None, "", "  ", {"x": 1}], "experience": None}
    )
    assert facts == ResumeFacts(name=None, skills=(), education=(), experience=())
    assert bounded_resume_facts({}) == ResumeFacts(name=None, skills=(), education=(), experience=())
