import copy

import pytest

from slate.domain.resume import ParsedResume, ResumeError, parse_text
from slate.domain.review import apply_skill_review

SOURCE = (
    "Alex Example\nSkills: Python, Git, Excel, communication\nEducation\nCommunity College, Year 11\n"
    "Work Experience\nCanteen service volunteer, Example Club\nHandled cash at a register.\n"
    "References\nAvailable on request"
)


@pytest.fixture
def parsed() -> ParsedResume:
    return parse_text(SOURCE)


def test_review_returns_new_version_and_never_mutates_input(parsed: ParsedResume) -> None:
    before = copy.deepcopy(parsed)
    reviewed = apply_skill_review(parsed, ["Python"], ["excel"], ["wound care"], True)
    assert reviewed is not parsed
    assert parsed == before
    assert parsed.skill_names == ("cash handling", "communication", "excel", "git", "python")
    assert reviewed.skill_names == ("cash handling", "communication", "git", "python", "wound care")
    assert reviewed.source_sha256 == parsed.source_sha256


def test_confirmed_skill_keeps_document_source(parsed: ParsedResume) -> None:
    reviewed = apply_skill_review(parsed, ["python"], [], [], True)
    by_skill = {e.skill: e for e in reviewed.skills}
    assert by_skill["python"].source == "known_phrase"
    assert by_skill["python"].review_status == "user_confirmed"
    assert by_skill["git"].review_status == "not_reviewed"


def test_added_skill_is_self_reported_not_document_evidence(parsed: ParsedResume) -> None:
    reviewed = apply_skill_review(parsed, [], [], ["Wound Care", "SQL"], True)
    by_skill = {e.skill: e for e in reviewed.skills}
    assert by_skill["wound care"].source == "user_statement"
    assert by_skill["wound care"].review_status == "self_reported"
    assert by_skill["wound care"].evidence == "Wound Care"
    assert by_skill["sql"].source == "user_statement"


def test_adding_a_skill_already_found_confirms_it_without_relabelling(parsed: ParsedResume) -> None:
    reviewed = apply_skill_review(parsed, [], [], ["Python"], True)
    [python] = [e for e in reviewed.skills if e.skill == "python"]
    assert python.source != "user_statement"
    assert python.review_status == "user_confirmed"


def test_added_skill_keeps_user_statement_origin_when_confirmed_again(parsed: ParsedResume) -> None:
    first = apply_skill_review(parsed, [], [], ["sql"], True)
    second = apply_skill_review(first, ["sql"], [], [], True)
    [sql] = [e for e in second.skills if e.skill == "sql"]
    assert sql.source == "user_statement" and sql.review_status == "user_confirmed"


def test_removed_known_skill_does_not_come_back(parsed: ParsedResume) -> None:
    reviewed = apply_skill_review(parsed, [], ["Excel", "git"], [], True)
    assert "excel" not in reviewed.skill_names and "git" not in reviewed.skill_names


def test_aliases_resolve_to_canonical_names() -> None:
    parsed = parse_text("Alex Example\nSkills: Postgres, React.js")
    reviewed = apply_skill_review(parsed, ["postgresql"], ["React"], ["Amazon Web Services"], True)
    assert reviewed.skill_names == ("aws", "postgresql")


def test_uncertain_skill_can_be_added_or_dismissed() -> None:
    parsed = parse_text("Alex Example\nSkills: Python\nCurrently learning Docker\nNo experience with SQL")
    assert {u.skill for u in parsed.uncertain_skills} == {"docker", "sql"}
    reviewed = apply_skill_review(parsed, [], ["sql"], ["docker"], True)
    assert reviewed.uncertain_skills == ()
    [docker] = [e for e in reviewed.skills if e.skill == "docker"]
    assert docker.source == "user_statement" and docker.review_status == "self_reported"
    assert "sql" not in reviewed.skill_names


@pytest.mark.parametrize("flag", [False, None, "yes", 1])
def test_review_without_explicit_confirmation_is_refused(parsed: ParsedResume, flag: object) -> None:
    with pytest.raises(ResumeError) as caught:
        apply_skill_review(parsed, ["python"], [], [], flag)  # type: ignore[arg-type]
    assert caught.value.code == "confirmation_required"


@pytest.mark.parametrize(
    "confirm, remove, add, code",
    [
        ([], [], ["sql\ninjection"], "invalid_skill"),
        ([], [], ["<script>"], "invalid_skill"),
        ([], [], ["x" * 71], "invalid_skill"),
        ([], [], ["one two three four five six"], "invalid_skill"),
        ([], [], ["   "], "invalid_skill"),
        ([], [], ["python\x00"], "invalid_skill"),
        ([], [], ["python \ud83d"], "invalid_skill"),
        ([], [], ["I use SQL every day"], "invalid_skill"),
        ([], [], ["x"] * 65, "too_many_skills"),
        (["sql"], [], [], "skill_not_on_resume"),
        ([], ["rust"], [], "skill_not_on_resume"),
        (["python"], ["python"], [], "conflicting_review"),
        ([], ["Python"], ["python"], "conflicting_review"),
    ],
)
def test_invalid_review_is_refused(
    parsed: ParsedResume, confirm: list[str], remove: list[str], add: list[str], code: str
) -> None:
    before = copy.deepcopy(parsed)
    with pytest.raises(ResumeError) as caught:
        apply_skill_review(parsed, confirm, remove, add, True)
    assert caught.value.code == code
    assert caught.value.message
    assert parsed == before
