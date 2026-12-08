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


MARKETING = {"S1": "Asha Verma", "S2": "Digital marketing", "S3": "GPA: 3.5/4"}


def test_number_must_match_a_whole_number_in_the_source() -> None:
    assert codes(check_grounding("GPA 3 [S3]", MARKETING, section="resume")) == ["number_not_in_source"]
    assert codes(check_grounding("GPA 5 [S3]", MARKETING, section="resume")) == ["number_not_in_source"]
    assert check_grounding("GPA 3.5/4 [S3]", MARKETING, section="resume") == []


def test_name_must_match_on_token_boundaries() -> None:
    violations = check_grounding("Git [S2]", MARKETING, section="resume")
    assert Violation("name_not_in_source", "Git", "Git") in violations


def test_tag_only_lines_still_get_citation_checks() -> None:
    assert codes(check_grounding("[S1] [J]", MARKETING, section="resume")) == ["job_cited_in_resume"]
    assert check_grounding("[S9]", MARKETING, section="resume") == [Violation("unknown_citation", "", "S9")]
    assert check_grounding("[S1]", MARKETING, section="resume") == []


def test_short_names_and_names_after_punctuation_are_checked() -> None:
    blocks = {"S1": "Audit intern at a firm"}
    violations = check_grounding("Audit intern at EY (Stripe) / Wise, -Acme [S1]", blocks, section="resume")
    names = [v.detail for v in violations if v.code == "name_not_in_source"]
    assert names == ["EY", "Stripe", "Wise", "Acme"]


def test_line_without_long_words_needs_one_overlapping_token() -> None:
    assert "low_overlap" in codes(check_grounding("Go dev [S2]", MARKETING, section="resume"))
    assert check_grounding("GPA 3.5 [S3]", MARKETING, section="resume") == []
