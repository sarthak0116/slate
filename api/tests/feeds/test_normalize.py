import pytest

from slate.feeds.normalize import classify_level, html_to_text, in_india


@pytest.mark.parametrize(
    ("title", "text", "level"),
    [
        ("Software Engineer, New Grad", "", "entry"),
        ("Product Management Intern", "", "intern"),
        ("SWE (UI) - Winter Intern", "", "intern"),
        ("Trainee - Recruitment Coordinator", "", "entry"),
        ("Graduate Engineer Trainee", "", "entry"),
        ("Associate TSE", "", "entry"),
        ("Software Engineer", "We want 0-2 years of experience.", "entry"),
        ("Data Analyst", "Freshers welcome.", "entry"),
        ("Software Engineer", "", "mid"),
        ("Software Engineer", "Minimum 3+ years of experience", "mid"),
        ("Senior Software Engineer", "", "senior"),
        ("Staff Engineer", "", "senior"),
        ("Software Engineer II", "", "mid"),
        ("Product Management- International Expansion (Experience 4-9 yrs)", "", "mid"),
        ("Engineering Manager", "", "senior"),
        ("Senior Intern Coordinator", "", "senior"),
    ],
)
def test_classify_level(title: str, text: str, level: str) -> None:
    assert classify_level(title, text) == level


@pytest.mark.parametrize(
    ("location", "remote", "ok"),
    [
        ("Bengaluru, India", False, True),
        ("Bangalore", False, True),
        ("Gurugram, Haryana", False, True),
        ("Noida, Uttar Pradesh", False, True),
        ("Onsite in Bangalore", False, True),
        ("Indore", False, True),
        ("Patna, Bihar", False, True),
        ("Hybrid in Navi Mumbai", False, True),
        ("Remote, India", False, True),
        ("Remote - India", False, True),
        ("India", True, True),
        ("Remote", True, False),
        ("Remote", False, False),
        ("San Francisco, CA", False, False),
        ("London", False, False),
        ("", False, False),
    ],
)
def test_in_india(location: str, remote: bool, ok: bool) -> None:
    assert in_india(location, remote) is ok


def test_html_to_text_unescapes_and_strips() -> None:
    raw = (
        "&lt;p&gt;Know &lt;b&gt;Python&lt;/b&gt; &amp;amp; SQL&lt;/p&gt;"
        "&lt;ul&gt;&lt;li&gt;Git&lt;/li&gt;&lt;/ul&gt;"
    )
    assert html_to_text(raw) == "Know Python & SQL\nGit"


def test_html_to_text_drops_script_and_style() -> None:
    assert html_to_text("<style>x{}</style><script>alert(1)</script><p>Hi</p>") == "Hi"


def test_hostile_years_text_is_fast() -> None:
    import time

    start = time.perf_counter()
    classify_level("Engineer", "1-" * 100_000)
    assert time.perf_counter() - start < 0.5
