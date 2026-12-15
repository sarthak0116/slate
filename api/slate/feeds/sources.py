"""Readers for the job sources: public company career boards (Greenhouse, Lever, Ashby) and the Adzuna
India search API. Every reader takes a `Fetch`, so tests never touch the network."""

import http.client
import json
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from importlib.resources import files
from typing import Any, Literal

from slate.feeds.normalize import html_to_text

Fetch = Callable[[str], bytes]

ALLOWED_HOSTS = frozenset({"api.adzuna.com", "boards-api.greenhouse.io", "api.lever.co", "api.ashbyhq.com"})
TIMEOUT_SECONDS = 15
# Big boards send every description at once (Stripe, Databricks: tens of MB). Hosts are fixed and trusted.
MAX_BYTES = 40_000_000


class FetchError(Exception):
    """A source could not be read. The message never carries the URL's query string, which holds the
    Adzuna key."""

    @classmethod
    def for_url(cls, url: str, reason: str) -> "FetchError":
        parts = urllib.parse.urlsplit(url)
        return cls(f"{parts.scheme}://{parts.netloc}{parts.path}: {reason}")


@dataclass(frozen=True)
class Posting:
    source: str
    source_id: str
    source_name: str
    title: str
    company: str
    location: str
    url: str
    text: str
    posted_at: datetime | None
    deadline: str | None
    remote: bool


@dataclass(frozen=True)
class Board:
    system: Literal["greenhouse", "lever", "ashby"]
    slug: str
    company: str


@dataclass(frozen=True)
class SourceConfig:
    boards: tuple[Board, ...]
    adzuna_queries: tuple[str, ...]
    adzuna_pages: int


def load_config() -> SourceConfig:
    data = json.loads(files("slate.feeds").joinpath("sources.json").read_text(encoding="utf-8"))
    return SourceConfig(
        boards=tuple(Board(b["system"], b["slug"], b["company"]) for b in data["boards"]),
        adzuna_queries=tuple(data["adzunaQueries"]),
        adzuna_pages=int(data["adzunaPages"]),
    )


def urllib_fetch(url: str) -> bytes:
    """GET one of the four source hosts over https, with a timeout and a size cap."""
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != "https" or parts.hostname not in ALLOWED_HOSTS:
        raise FetchError.for_url(url, "host not allowed")
    request = urllib.request.Request(
        url, headers={"User-Agent": "Slate-jobs-refresh", "Accept": "application/json"}
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            body: bytes = response.read(MAX_BYTES + 1)
    except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError, ValueError) as exc:
        raise FetchError.for_url(url, type(exc).__name__) from None
    if len(body) > MAX_BYTES:
        raise FetchError.for_url(url, "response too large")
    return body


def _json(url: str, fetch: Fetch) -> Any:
    body = fetch(url)
    try:
        return json.loads(body)
    except (ValueError, UnicodeDecodeError):
        raise FetchError.for_url(url, "not JSON") from None


def _when(value: object) -> datetime | None:
    if isinstance(value, int | float):
        return datetime.fromtimestamp(value / 1000, UTC)
    if isinstance(value, str) and value:
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)
    return None


def _deadline(value: object) -> str | None:
    when = _when(value)
    return when.date().isoformat() if when else None


def _clean(text: object) -> str:
    return " ".join(str(text or "").split())


def board_url(board: Board) -> str:
    slug = urllib.parse.quote(board.slug, safe="")
    if board.system == "greenhouse":
        return f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true"
    if board.system == "lever":
        return f"https://api.lever.co/v0/postings/{slug}?mode=json"
    return f"https://api.ashbyhq.com/posting-api/job-board/{slug}"


def fetch_board(board: Board, fetch: Fetch) -> tuple[Posting, ...]:
    """Every current posting on one company's public board."""
    url = board_url(board)
    data = _json(url, fetch)
    try:
        if board.system == "greenhouse":
            return tuple(_greenhouse(board, job) for job in data["jobs"])
        if board.system == "lever":
            return tuple(_lever(board, job) for job in data)
        return tuple(_ashby(board, job) for job in data["jobs"] if job.get("isListed", True))
    except (KeyError, TypeError, AttributeError):
        raise FetchError.for_url(url, "unexpected shape") from None


def _base(board: Board) -> dict[str, str]:
    return {"source": f"{board.system}:{board.slug}", "source_name": f"{board.company} careers page"}


def _greenhouse(board: Board, job: dict[str, Any]) -> Posting:
    return Posting(
        **_base(board),
        source_id=str(job["id"]),
        title=_clean(job["title"]),
        company=board.company,
        location=_clean((job.get("location") or {}).get("name")),
        url=str(job["absolute_url"]),
        text=html_to_text(str(job.get("content") or "")),
        posted_at=_when(job.get("first_published") or job.get("updated_at")),
        deadline=_deadline(job.get("application_deadline")),
        remote=False,
    )


def _lever(board: Board, job: dict[str, Any]) -> Posting:
    categories = job.get("categories") or {}
    location = _clean(categories.get("location"))
    if job.get("country") == "IN" and "india" not in location.casefold():
        location = f"{location}, India" if location else "India"
    parts = [str(job.get("descriptionPlain") or "")]
    for item in job.get("lists") or []:
        parts.append(str(item.get("text") or ""))
        parts.append(html_to_text(str(item.get("content") or "")))
    parts.append(str(job.get("additionalPlain") or ""))
    return Posting(
        **_base(board),
        source_id=str(job["id"]),
        title=_clean(job["text"]),
        company=board.company,
        location=location,
        url=str(job["hostedUrl"]),
        text="\n".join(p for p in parts if p.strip()),
        posted_at=_when(job.get("createdAt")),
        deadline=None,
        remote=job.get("workplaceType") == "remote",
    )


def _ashby(board: Board, job: dict[str, Any]) -> Posting:
    places = [_clean(job.get("location"))]
    places += [_clean(s.get("location")) for s in job.get("secondaryLocations") or []]
    return Posting(
        **_base(board),
        source_id=str(job["id"]),
        title=_clean(job["title"]),
        company=board.company,
        location=" / ".join(p for p in places if p),
        url=str(job["jobUrl"]),
        text=str(job.get("descriptionPlain") or ""),
        posted_at=_when(job.get("publishedAt")),
        deadline=None,
        remote=bool(job.get("isRemote")),
    )


def adzuna_url(query: str, page: int, app_id: str, app_key: str) -> str:
    params = urllib.parse.urlencode(
        {
            "app_id": app_id,
            "app_key": app_key,
            "results_per_page": 50,
            "what": query,
            "content-type": "application/json",
        }
    )
    return f"https://api.adzuna.com/v1/api/jobs/in/search/{int(page)}?{params}"


def fetch_adzuna(query: str, page: int, app_id: str, app_key: str, fetch: Fetch) -> tuple[Posting, ...]:
    """One page of an Adzuna India search. Adzuna sends a shortened description, so skills are fewer."""
    url = adzuna_url(query, page, app_id, app_key)
    data = _json(url, fetch)
    try:
        return tuple(
            Posting(
                source="adzuna",
                source_id=str(job["id"]),
                source_name="Adzuna",
                title=_clean(html_to_text(str(job["title"]))),
                company=_clean((job.get("company") or {}).get("display_name")),
                location=_clean((job.get("location") or {}).get("display_name")),
                url=str(job["redirect_url"]),
                text=html_to_text(str(job.get("description") or "")),
                posted_at=_when(job.get("created")),
                deadline=None,
                remote=False,
            )
            for job in data["results"]
        )
    except (KeyError, TypeError, AttributeError):
        raise FetchError.for_url(url, "unexpected shape") from None
