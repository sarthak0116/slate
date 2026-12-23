"""User-pasted job descriptions ("targets"). Pure functions, no I/O.

A target is private, user-provided context: not a verified listing and not employer-confirmed. The
source URL is display metadata only and is never fetched. Target text is never applicant evidence.
"""

import hashlib
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Literal, Protocol
from urllib.parse import urlsplit
from uuid import UUID, uuid4

from slate.domain.errors import DomainError
from slate.domain.jobs import Listing
from slate.domain.skills import find_known_skills

Label = Literal["user_pasted_not_verified", "fetched_from_link"]
LABEL: Label = "user_pasted_not_verified"
LINK_LABEL: Label = "fetched_from_link"
TITLE_MAX = 120
ORGANIZATION_MAX = 160
RAW_TEXT_MAX = 200_000
SOURCE_URL_MAX = 2_000


class TargetError(DomainError):
    pass


@dataclass(frozen=True)
class Target:
    """One immutable target version. A revision is a new Target with `parent_id` set."""

    id: UUID
    root_id: UUID
    parent_id: UUID | None
    title: str
    organization: str
    raw_text: str
    raw_sha256: str
    source_url: str | None
    label: Label = LABEL


def create_target(
    title: str, organization: str, raw_text: str, source_url: str | None = None, label: Label = LABEL
) -> Target:
    """Validate and snapshot a pasted target. `raw_text` is stored and hashed exactly as given.
    `label` is LINK_LABEL when Slate read the text from a job link."""
    return _build(None, title, organization, raw_text, source_url, label)


def revise_target(
    parent: Target, title: str, organization: str, raw_text: str, source_url: str | None = None
) -> Target:
    """A new version of `parent` with the given content, validated like a new target. The parent is
    not changed; callers reset approvals with `drafts_needing_reset`."""
    return _build(parent, title, organization, raw_text, source_url)


class DraftRef(Protocol):
    """What `drafts_needing_reset` reads from a draft."""

    @property
    def id(self) -> UUID: ...
    @property
    def target_id(self) -> UUID | None: ...
    @property
    def status(self) -> str: ...


def drafts_needing_reset(
    lineage_ids: Iterable[UUID], current_target_id: UUID, drafts: Iterable[DraftRef]
) -> tuple[UUID, ...]:
    """Ids of approved drafts tied to a version of this target lineage other than the current one,
    in input order. Their approval must be cleared; rejected drafts stay terminal."""
    earlier = set(lineage_ids) - {current_target_id}
    return tuple(d.id for d in drafts if d.status == "approved" and d.target_id in earlier)


def target_skills(target: Target) -> tuple[str, ...]:
    """Catalog skills the pasted text mentions, sorted: matching context, never applicant evidence.

    Every mention counts, including "Required skills:" lines that resume parsing treats as
    instructions. A negated mention ("no Java needed") also counts; unknown requirements are not
    listed and stay in the raw text only."""
    return tuple(sorted({e.skill for e in find_known_skills(target.raw_text)}))


def as_listing(target: Target) -> Listing:
    """The target as a listing for `jobs.match`. It has no location, deadline or freshness evidence,
    so those fields are empty and the result is not for search or freshness."""
    return Listing(
        source=LABEL,
        source_id=str(target.id),
        title=target.title,
        company=target.organization,
        location="",
        deadline=None,
        url=target.source_url or "",
        skills=target_skills(target),
    )


def _build(
    parent: Target | None,
    title: str,
    organization: str,
    raw_text: str,
    source_url: str | None,
    label: Label = LABEL,
) -> Target:
    target_id = uuid4()
    if raw_text.strip() == "" or len(raw_text) > RAW_TEXT_MAX or _has_controls(raw_text, allow="\t\n\r"):
        raise TargetError(
            "invalid_raw_text",
            f"Paste the job description as plain text of at most {RAW_TEXT_MAX} characters.",
        )
    return Target(
        id=target_id,
        root_id=parent.root_id if parent else target_id,
        parent_id=parent.id if parent else None,
        title=_label(title, "title", TITLE_MAX),
        organization=_label(organization, "organization", ORGANIZATION_MAX),
        raw_text=raw_text,
        raw_sha256=hashlib.sha256(raw_text.encode("utf-8")).hexdigest(),
        source_url=_source_url(source_url),
        label=label,
    )


def _has_controls(text: str, allow: str = "") -> bool:
    """True for control characters and lone surrogates (which cannot be UTF-8 encoded). Invisible
    format characters are allowed: soft hyphens and emoji joiners are common in pasted text."""
    return any(unicodedata.category(c) in ("Cc", "Cs") and c not in allow for c in text)


def _label(value: str, field: str, max_len: int) -> str:
    value = value.strip()
    if not value or len(value) > max_len or any(unicodedata.category(c).startswith("C") for c in value):
        raise TargetError(
            f"invalid_{field}",
            f"Enter the {field} on one line, at most {max_len} characters, without hidden characters.",
        )
    return value


def _source_url(url: str | None) -> str | None:
    """A display-only http(s) link that is safe to render: no credentials, controls or whitespace."""
    url = (url or "").strip()
    if not url:
        return None
    invalid = TargetError(
        "invalid_source_url",
        f"Enter a plain http or https link of at most {SOURCE_URL_MAX} characters, without a password.",
    )
    if (
        len(url) > SOURCE_URL_MAX
        or "\\" in url
        or any(c.isspace() or unicodedata.category(c).startswith("C") for c in url)
    ):
        raise invalid
    try:
        parts = urlsplit(url)
        parts.port  # noqa: B018 - raises ValueError for an out-of-range port
    except ValueError:
        raise invalid from None
    if parts.scheme not in ("http", "https") or not parts.hostname or "@" in parts.netloc:
        raise invalid
    return url
