from dataclasses import dataclass

from slate.domain.errors import DomainError

PASTE_INSTEAD = "Paste the description instead."
REFUSED_SITE = f"This site doesn't allow other apps to read its pages. {PASTE_INSTEAD}"


class LinkError(DomainError):
    """`link_not_allowed`: a refused site or address. `link_unreadable`: nothing could be read."""

    @classmethod
    def not_allowed(cls, message: str = f"Slate can't open that link. {PASTE_INSTEAD}") -> "LinkError":
        return cls("link_not_allowed", message)

    @classmethod
    def unreadable(
        cls, message: str = f"Slate couldn't read a job posting there. {PASTE_INSTEAD}"
    ) -> "LinkError":
        return cls("link_unreadable", message)


@dataclass(frozen=True)
class FetchedPage:
    url: str  # the final URL, after redirects
    content_type: str
    body: bytes


@dataclass(frozen=True)
class ReadPosting:
    title: str
    company: str
    location: str
    url: str
    text: str
    site: str
