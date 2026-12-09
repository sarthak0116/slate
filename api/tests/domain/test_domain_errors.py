import pytest

from slate.domain.errors import DomainError
from slate.domain.interview import InterviewError, resolve_role
from slate.domain.jobs import JobsError
from slate.domain.resume import ResumeError, parse_text


def test_domain_error_carries_code_and_message() -> None:
    err = DomainError("resume_too_short", "Resume text is empty or too short to parse.")
    assert err.code == "resume_too_short"
    assert err.message == "Resume text is empty or too short to parse."
    assert str(err) == err.message


@pytest.mark.parametrize("cls", [ResumeError, JobsError, InterviewError])
def test_feature_errors_are_domain_errors(cls: type[DomainError]) -> None:
    assert issubclass(cls, DomainError)
    err = cls("some_code", "Some message.")
    assert (err.code, err.message, str(err)) == ("some_code", "Some message.", "Some message.")


def test_raised_feature_errors_are_caught_as_domain_errors() -> None:
    with pytest.raises(DomainError) as resume_err:
        parse_text("")
    assert resume_err.value.code == "resume_too_short"
    with pytest.raises(DomainError) as interview_err:
        resolve_role("Astronaut")
    assert interview_err.value.code == "role_unknown"
