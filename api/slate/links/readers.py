"""One reader per job site. Each turns a pasted job link into the posting's text, reading the site's own
public job data where it has some, through `safe_fetch`. Sites whose terms forbid automated reading are
refused by name; any other site is read only from the schema.org JobPosting data it publishes."""

import html
import json
import re
import urllib.parse
from collections.abc import Callable
from typing import Any

from slate.feeds.normalize import html_to_text
from slate.links.safe_fetch import safe_fetch
from slate.links.types import REFUSED_SITE, FetchedPage, LinkError, ReadPosting

Fetch = Callable[[str], FetchedPage]

BLOCKED_SITES = (
    "linkedin.com",
    "naukri.com",
    "indeed.com",
    "glassdoor.com",
    "glassdoor.co.in",
    "instahyre.com",
)
BLOCKED_MESSAGE = REFUSED_SITE


def _host(url: str) -> str:
    try:
        return (urllib.parse.urlsplit(url).hostname or "").lower()
    except ValueError:
        return ""


def _on(host: str, domain: str) -> bool:
    return host == domain or host.endswith("." + domain)


def _json(page: FetchedPage) -> Any:
    try:
        return json.loads(page.body)
    except (ValueError, UnicodeDecodeError):
        raise LinkError.unreadable() from None


def _clean(value: object) -> str:
    return " ".join(str(value or "").split())


def _posting(title: object, company: object, location: object, url: str, text: str, site: str) -> ReadPosting:
    title_text = _clean(title)
    if not title_text or not text.strip():
        raise LinkError.unreadable()
    return ReadPosting(title_text, _clean(company), _clean(location), url, text.strip(), site)


def _amazon(url: str, parts: urllib.parse.SplitResult, fetch: Fetch) -> ReadPosting:
    match = re.search(r"/jobs/(\d{1,12})(?:/|$)", parts.path)
    if not match:
        raise LinkError.unreadable()
    api = f"https://www.amazon.jobs/en/search.json?job_id_icims[]={match.group(1)}&result_limit=1"
    try:
        job = _json(fetch(api))["jobs"][0]
        sections = [
            ("Description", job.get("description")),
            ("Basic qualifications", job.get("basic_qualifications")),
            ("Preferred qualifications", job.get("preferred_qualifications")),
        ]
    except (KeyError, IndexError, TypeError, AttributeError):
        raise LinkError.unreadable() from None
    text = "\n".join(f"{name}\n{html_to_text(str(body))}" for name, body in sections if body)
    location = job.get("normalized_location") or job.get("location")
    # company_name is the hiring legal entity (e.g. "ADCI HYD 13 SEZ"); students know it as Amazon.
    return _posting(job.get("title"), "Amazon", location, url, text, "amazon.jobs")


def _google(url: str, page: FetchedPage) -> ReadPosting:
    doc = page.body.decode("utf-8", "replace")
    title_match = re.search(r"<title>(.*?)</title>", doc, re.S)
    title = html.unescape(title_match.group(1)) if title_match else ""
    title = re.split(r"\s+[—-]\s+Google Careers", title)[0]
    head_at = doc.find("<h2")
    start = doc.find("Minimum qualifications", max(head_at, 0))
    if start < 0:
        raise LinkError.unreadable()
    # The detail block runs to the end of its Responsibilities list; the search results after it repeat
    # other jobs' qualifications.
    resp = doc.find("Responsibilities", start)
    end = doc.find("</ul>", resp) + 5 if resp >= 0 else start + 20_000
    text = html_to_text(doc[doc.rfind("<", 0, start) : end])
    head = html_to_text(doc[max(head_at, 0) : start])
    # The material icon name "place" sits right before the location text.
    place = re.search(r"place\s*([A-Z][^\n]*)", head)
    location = place.group(1) if place else ""
    return _posting(title, "Google", location, url, text, "google.com")


def _greenhouse(url: str, slug: str, job_id: str, fetch: Fetch) -> ReadPosting:
    api = f"https://boards-api.greenhouse.io/v1/boards/{urllib.parse.quote(slug)}/jobs/{urllib.parse.quote(job_id)}"
    job = _json(fetch(api))
    if not isinstance(job, dict):
        raise LinkError.unreadable()
    company = job.get("company_name") or slug
    location = (job.get("location") or {}).get("name")
    return _posting(
        job.get("title"), company, location, url, html_to_text(str(job.get("content") or "")), "greenhouse"
    )


def _lever(url: str, slug: str, job_id: str, fetch: Fetch) -> ReadPosting:
    api = (
        f"https://api.lever.co/v0/postings/{urllib.parse.quote(slug)}/{urllib.parse.quote(job_id)}?mode=json"
    )
    job = _json(fetch(api))
    if not isinstance(job, dict):
        raise LinkError.unreadable()
    parts = [str(job.get("descriptionPlain") or "")]
    for item in job.get("lists") or []:
        parts += [str(item.get("text") or ""), html_to_text(str(item.get("content") or ""))]
    parts.append(str(job.get("additionalPlain") or ""))
    location = (job.get("categories") or {}).get("location")
    text = "\n".join(p for p in parts if p.strip())
    return _posting(job.get("text"), slug, location, url, text, "lever")


def _workday(url: str, host: str, path: str, fetch: Fetch) -> ReadPosting:
    segments = [s for s in path.split("/") if s]
    if "job" not in segments or segments.index("job") < 1:
        raise LinkError.unreadable()
    at = segments.index("job")
    site, rest = segments[at - 1], "/".join(segments[at + 1 :])
    tenant = host.split(".")[0]
    data = _json(fetch(f"https://{host}/wday/cxs/{tenant}/{site}/job/{rest}"))
    try:
        info = data["jobPostingInfo"]
        company = (data.get("hiringOrganization") or {}).get("name") or tenant
    except (KeyError, TypeError, AttributeError):
        raise LinkError.unreadable() from None
    text = html_to_text(str(info.get("jobDescription") or ""))
    return _posting(info.get("title"), company, info.get("location"), url, text, "workday")


def _microsoft(url: str, job_id: str, fetch: Fetch) -> ReadPosting:
    api = (
        "https://apply.careers.microsoft.com/api/pcsx/position_details"
        f"?position_id={urllib.parse.quote(job_id)}&domain=microsoft.com&hl=en"
    )
    try:
        data = _json(fetch(api))["data"]
        locations = data.get("locations") or []
    except (KeyError, TypeError, AttributeError):
        raise LinkError.unreadable() from None
    text = html_to_text(str(data.get("jobDescription") or ""))
    return _posting(
        data.get("name"), "Microsoft", " / ".join(map(str, locations)), url, text, "microsoft.com"
    )


def _jsonld_postings(doc: str) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    for block in re.findall(r"<script[^>]*application/ld\+json[^>]*>(.*?)</script>", doc, re.S | re.I):
        try:
            data = json.loads(block)
        except ValueError:
            continue
        stack = [data]
        while stack:
            item = stack.pop()
            if isinstance(item, list):
                stack.extend(item)
            elif isinstance(item, dict):
                kind = item.get("@type")
                if kind == "JobPosting" or (isinstance(kind, list) and "JobPosting" in kind):
                    found.append(item)
                stack.extend(v for k, v in item.items() if k == "@graph")
    return found


def _place(value: Any) -> str:
    places = value if isinstance(value, list) else [value]
    names = []
    for place in places:
        if not isinstance(place, dict):
            continue
        address = place.get("address") or {}
        if isinstance(address, dict):
            bits = [address.get(k) for k in ("addressLocality", "addressRegion", "addressCountry")]
            country = bits[2]
            if isinstance(country, dict):
                bits[2] = country.get("name")
            names.append(", ".join(_clean(b) for b in bits if b))
    return " / ".join(n for n in names if n)


def _generic(url: str, page: FetchedPage, site: str) -> ReadPosting:
    postings = _jsonld_postings(page.body.decode("utf-8", "replace"))
    if not postings:
        raise LinkError.unreadable()
    job = postings[0]
    org = job.get("hiringOrganization")
    company = org.get("name") if isinstance(org, dict) else org
    parts = [html_to_text(str(job.get("description") or ""))]
    for key, label in (
        ("qualifications", "Qualifications"),
        ("experienceRequirements", "Experience"),
        ("educationRequirements", "Education"),
        ("skills", "Skills"),
    ):
        value = job.get(key)
        if isinstance(value, dict):
            value = value.get("description") or value.get("name")
        if value:
            parts.append(f"{label}\n{html_to_text(str(value))}")
    text = "\n".join(p for p in parts if p.strip())
    return _posting(job.get("title"), company, _place(job.get("jobLocation")), url, text, site)


def allowed_host(host: str) -> bool:
    return not any(_on(host.lower(), blocked) for blocked in BLOCKED_SITES)


def _fetch_allowed(url: str) -> FetchedPage:
    return safe_fetch(url, allow_host=allowed_host)


def read_link(url: str, fetch: Fetch = _fetch_allowed) -> ReadPosting:
    """The posting behind a job link, or LinkError. Never contacts or reads a refused site, also when a
    link redirects there."""
    try:
        parts = urllib.parse.urlsplit(url)
        parts.port  # noqa: B018 - raises ValueError on a malformed port or bracket
    except ValueError:
        raise LinkError.not_allowed() from None
    host = _host(url)
    if not host or any(c.isspace() for c in url):
        raise LinkError.not_allowed()
    if not allowed_host(host):
        raise LinkError.not_allowed(BLOCKED_MESSAGE)
    path = parts.path
    if _on(host, "amazon.jobs"):
        return _amazon(url, parts, fetch)
    if _on(host, "google.com") and "/about/careers/applications/jobs/results/" in path:
        return _google(url, fetch(url))
    gh = re.match(r"^/([\w.-]+)/jobs/(\d+)", path)
    if host in ("boards.greenhouse.io", "job-boards.greenhouse.io") and gh:
        return _greenhouse(url, gh.group(1), gh.group(2), fetch)
    lv = re.match(r"^/([\w.-]+)/([0-9a-f-]{36})", path)
    if host in ("jobs.lever.co", "jobs.eu.lever.co") and lv:
        return _lever(url, lv.group(1), lv.group(2), fetch)
    if host.endswith(".myworkdayjobs.com"):
        return _workday(url, host, path, fetch)
    ms = re.match(r"^/careers/job/(\d+)", path)
    if host == "apply.careers.microsoft.com" and ms:
        return _microsoft(url, ms.group(1), fetch)
    page = fetch(url)
    if not allowed_host(_host(page.url)):
        raise LinkError.not_allowed(BLOCKED_MESSAGE)
    return _generic(page.url, page, _host(page.url) or host)
