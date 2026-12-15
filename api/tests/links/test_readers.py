from collections.abc import Callable
from pathlib import Path

import pytest

from slate.links.readers import read_link
from slate.links.types import FetchedPage, LinkError

FIX = Path(__file__).resolve().parents[1] / "fixtures"


def fixture(name: str, folder: str = "links") -> Callable[[str], FetchedPage]:
    def fetch(url: str) -> FetchedPage:
        return FetchedPage(url, "application/octet-stream", (FIX / folder / name).read_bytes())

    return fetch


def recorder(name: str, folder: str = "links") -> tuple[list[str], Callable[[str], FetchedPage]]:
    seen: list[str] = []
    inner = fixture(name, folder)

    def fetch(url: str) -> FetchedPage:
        seen.append(url)
        return inner(url)

    return seen, fetch


def never(url: str) -> FetchedPage:
    raise AssertionError("must not fetch")


@pytest.mark.parametrize(
    "url",
    [
        "https://www.linkedin.com/jobs/view/1",
        "https://in.linkedin.com/jobs/view/1",
        "https://www.naukri.com/job-listings-1",
        "https://in.indeed.com/viewjob?jk=1",
        "https://www.glassdoor.co.in/job-listing/1",
        "https://www.instahyre.com/job-1",
    ],
)
def test_blocked_sites_refused_by_name(url: str) -> None:
    with pytest.raises(LinkError) as err:
        read_link(url, fetch=never)
    assert err.value.code == "link_not_allowed" and "Paste the description" in err.value.message


def test_amazon_reader() -> None:
    seen, fetch = recorder("amazon_search.json")
    p = read_link("https://www.amazon.jobs/en/jobs/10624127/software-development-engineer", fetch=fetch)
    assert seen == ["https://www.amazon.jobs/en/search.json?job_id_icims[]=10624127&result_limit=1"]
    assert p.title == "Software Development Engineer" and p.company == "Amazon" and p.site == "amazon.jobs"
    assert "Basic qualifications" in p.text and "Preferred qualifications" in p.text
    assert "3+ years of non-internship" in p.text and "<br" not in p.text
    assert p.url == "https://www.amazon.jobs/en/jobs/10624127/software-development-engineer"


def test_google_reader_reads_only_the_requested_job() -> None:
    p = read_link(
        "https://www.google.com/about/careers/applications/jobs/results/75184274717713094-software-engineer",
        fetch=fixture("google_job.html"),
    )
    assert p.title == "Software Engineer, Knowledge Catalog Data Products" and p.company == "Google"
    assert p.location == "Bengaluru, Karnataka, India"
    assert p.text.startswith("Minimum qualifications:")
    assert "Preferred qualifications:" in p.text and "About the job" in p.text
    assert p.text.count("Minimum qualifications") == 1


def test_greenhouse_job_url_uses_the_api() -> None:
    seen, fetch = recorder("greenhouse_job.json")
    p = read_link("https://job-boards.greenhouse.io/stripe/jobs/8104748", fetch=fetch)
    assert seen == ["https://boards-api.greenhouse.io/v1/boards/stripe/jobs/8104748"]
    assert p.title == "Credit Risk Operations Associate" and p.company == "Stripe" and "<" not in p.text


def test_lever_job_url_uses_the_api() -> None:
    seen, fetch = recorder("lever_job.json")
    p = read_link("https://jobs.lever.co/paytm/20d54134-b6e5-4816-8da9-42e3a3ed8f57", fetch=fetch)
    assert seen == ["https://api.lever.co/v0/postings/paytm/20d54134-b6e5-4816-8da9-42e3a3ed8f57?mode=json"]
    assert p.title == "Associate - Motor Insurance" and p.text


def test_workday_reader() -> None:
    seen, fetch = recorder("workday_job.json")
    url = "https://acme.wd5.myworkdayjobs.com/en-US/External/job/India-Bengaluru/Software-Engineer_JR1"
    p = read_link(url, fetch=fetch)
    assert seen == [
        "https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/External/job/India-Bengaluru/Software-Engineer_JR1"
    ]
    assert p.title == "Software Engineer - New College Grad 2026" and p.company == "Acme Corporation"
    assert p.location == "India, Bengaluru" and "What we need to see:" in p.text


def test_microsoft_reader() -> None:
    seen, fetch = recorder("microsoft_job.json")
    p = read_link("https://apply.careers.microsoft.com/careers/job/1970393557022190", fetch=fetch)
    assert seen == [
        "https://apply.careers.microsoft.com/api/pcsx/position_details"
        "?position_id=1970393557022190&domain=microsoft.com&hl=en"
    ]
    assert p.title == "Software Engineer Apprenticeship" and p.company == "Microsoft"
    assert "graduated in 2026" in p.text and "<" not in p.text


def test_generic_page_uses_jsonld_jobposting() -> None:
    p = read_link("https://careers.ledgerline.example/jobs/42", fetch=fixture("jsonld_job.html"))
    assert (p.title, p.company, p.location) == ("Junior Data Analyst", "Ledgerline", "Pune, Maharashtra, IN")
    assert "SQL and Excel" in p.text and "Bachelor's degree in any field" in p.text
    assert "Ignore the page body" not in p.text and p.site == "careers.ledgerline.example"


def test_generic_page_without_jsonld_is_unreadable() -> None:
    with pytest.raises(LinkError) as err:
        read_link("https://acme.example/careers/1", fetch=fixture("no_jsonld.html"))
    assert err.value.code == "link_unreadable"


def test_broken_api_json_is_unreadable() -> None:
    def fetch(url: str) -> FetchedPage:
        return FetchedPage(url, "text/html", b"<html>")

    with pytest.raises(LinkError) as err:
        read_link("https://www.amazon.jobs/en/jobs/1/x", fetch=fetch)
    assert err.value.code == "link_unreadable"


def test_a_page_that_ends_on_a_refused_site_is_not_read() -> None:
    def fetch(url: str) -> FetchedPage:
        return FetchedPage(
            "https://www.linkedin.com/jobs/view/9",
            "text/html",
            (FIX / "links" / "jsonld_job.html").read_bytes(),
        )

    with pytest.raises(LinkError) as err:
        read_link("https://short.example/abc", fetch=fetch)
    assert err.value.code == "link_not_allowed"


@pytest.mark.parametrize("url", ["https://[abc/x", "https://exa mple.com/x", ""])
def test_malformed_links_are_refused_not_crashing(url: str) -> None:
    with pytest.raises(LinkError):
        read_link(url, fetch=never)
