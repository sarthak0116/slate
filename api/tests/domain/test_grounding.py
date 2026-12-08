from slate.domain.grounding import Violation, build_grounded_prompt, check_grounding, source_blocks

RESUME = (
    "Asha Verma\n"
    "B.Tech Computer Science, IIITM Gwalior, 2027\n"
    "\n"
    "Intern at ExampleCo (3 months)\n"
    "Skills: Python, Git, Excel\n"
)
JOB = "Data Analyst at ExampleCo (Indore).\nSkills wanted: Python, SQL."
BLOCKS = source_blocks(RESUME, JOB)


def codes(violations: list[Violation]) -> list[str]:
    return [v.code for v in violations]


def test_blocks_number_resume_lines_and_add_the_job() -> None:
    assert BLOCKS == {
        "S1": "Asha Verma",
        "S2": "B.Tech Computer Science, IIITM Gwalior, 2027",
        "S3": "Intern at ExampleCo (3 months)",
        "S4": "Skills: Python, Git, Excel",
        "J": "Data Analyst at ExampleCo (Indore). Skills wanted: Python, SQL.",
    }


def test_blocks_skip_an_empty_job() -> None:
    assert source_blocks("Asha\n", "  \n") == {"S1": "Asha"}


def test_prompt_lists_blocks_and_rules() -> None:
    prompt = build_grounded_prompt(BLOCKS)
    assert "[S3] Intern at ExampleCo (3 months)" in prompt
    assert "[J] Data Analyst at ExampleCo" in prompt
    assert "may not cite [J]" in prompt
    assert '"resume"' in prompt and '"coverNote"' in prompt


def test_clean_draft_passes() -> None:
    resume = (
        "Asha Verma [S1]\n"
        "B.Tech Computer Science, IIITM Gwalior, 2027 [S2]\n"
        "Intern at ExampleCo (3 months) [S3]\n"
        "Skills: Python, Git, Excel [S4]\n"
    )
    note = (
        "I am applying for the Data Analyst role at ExampleCo [J]\n"
        "\n"
        "I know Python, Git and Excel from my internship [S3][S4]\n"
    )
    assert check_grounding(resume, BLOCKS, section="resume") == []
    assert check_grounding(note, BLOCKS, section="cover_note") == []


def test_uncited_line() -> None:
    assert check_grounding("Asha Verma", BLOCKS, section="resume") == [
        Violation("missing_citation", "Asha Verma", "")
    ]


def test_unknown_citation() -> None:
    assert check_grounding("Asha Verma [S9]", BLOCKS, section="resume") == [
        Violation("unknown_citation", "Asha Verma", "S9")
    ]


def test_job_cited_in_resume() -> None:
    """Observed live failure: the model put the job posting into the resume section."""
    violations = check_grounding("Data Analyst at ExampleCo, Indore [J]", BLOCKS, section="resume")
    assert codes(violations) == ["job_cited_in_resume"]


def test_invented_number() -> None:
    violations = check_grounding(
        "I improved efficiency by 40% at ExampleCo [S3]", BLOCKS, section="cover_note"
    )
    assert Violation("number_not_in_source", "I improved efficiency by 40% at ExampleCo", "40") in violations


def test_numbers_must_be_in_the_cited_block() -> None:
    assert check_grounding("IIITM Gwalior, 2027 [S2]", BLOCKS, section="resume") == []
    assert "number_not_in_source" in codes(
        check_grounding("IIITM Gwalior, 2027 [S1]", BLOCKS, section="resume")
    )


def test_invented_name() -> None:
    violations = check_grounding("Skills: Python, Git. Strong with SQL. [S4]", BLOCKS, section="resume")
    assert [v.detail for v in violations if v.code == "name_not_in_source"] == ["Strong", "SQL"]


def test_name_before_a_full_stop_is_matched_without_it() -> None:
    assert check_grounding("Skills: Python, Git. [S4]", BLOCKS, section="resume") == []


def test_ungrounded_line() -> None:
    """The observed failure mode: plausible but invented experience in the cover note."""
    line = "I have hands-on experience with data analysis and cross-team collaboration [S3]"
    violations = check_grounding(line, BLOCKS, section="cover_note")
    assert codes(violations) == ["low_overlap"]


def test_content_words_prefix_match() -> None:
    """'internship' matches 'Intern'; tag-only and blank lines are skipped."""
    assert check_grounding("My internship at ExampleCo [S3]\n[S1]\n\n", BLOCKS, section="resume") == []
