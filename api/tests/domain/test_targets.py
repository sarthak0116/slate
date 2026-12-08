import copy
import hashlib
from dataclasses import dataclass
from uuid import UUID, uuid4

import pytest

from slate.domain.errors import DomainError
from slate.domain.targets import LABEL, TargetError, create_target, drafts_needing_reset, revise_target

RAW = "We need someone with customer service experience."


def test_create_stores_fields_and_label() -> None:
    t = create_target("Store Supervisor", "Example Retail", RAW, "https://example.com/jobs/1")
    assert (t.title, t.organization, t.raw_text) == ("Store Supervisor", "Example Retail", RAW)
    assert t.source_url == "https://example.com/jobs/1"
    assert t.label == LABEL == "user_pasted_not_verified"
    assert t.parent_id is None and t.root_id == t.id


def test_raw_text_is_stored_and_hashed_exactly() -> None:
    raw = "  Line one.\n\tLine two with  double   spaces.\r\nLine three.  "
    t = create_target("Role", "Org", raw)
    assert t.raw_text == raw
    assert t.raw_sha256 == hashlib.sha256(raw.encode("utf-8")).hexdigest()


def test_hash_is_deterministic_and_sensitive_to_text() -> None:
    a = create_target("Role", "Org", "Same text.")
    b = create_target("Role", "Org", "Same text.")
    c = create_target("Role", "Org", "Same text!")
    assert a.raw_sha256 == b.raw_sha256 != c.raw_sha256
    assert a.id != b.id


def test_weird_unicode_and_markup_kept_exact() -> None:
    raw = "Résumé 🚀 <script>alert(1)</script> {{template}} &amp; “quotes” soft\u00adhyphen 👩\u200d💻"
    t = create_target("Rôle 🎯", "Café ✓", raw)
    assert t.raw_text == raw
    assert (t.title, t.organization) == ("Rôle 🎯", "Café ✓")


def test_labels_are_trimmed() -> None:
    t = create_target("  Role  ", " Org ", RAW)
    assert (t.title, t.organization) == ("Role", "Org")


def test_raw_text_at_the_limit_is_accepted() -> None:
    assert len(create_target("Role", "Org", "x" * 200_000).raw_text) == 200_000


@pytest.mark.parametrize(
    "title", ["", "   ", "x" * 121, "bad\ntitle", "bad\x00title", "invisible\u200btitle"]
)
def test_rejects_bad_titles(title: str) -> None:
    with pytest.raises(TargetError) as err:
        create_target(title, "Org", RAW)
    assert err.value.code == "invalid_title"


@pytest.mark.parametrize("org", ["", "  ", "x" * 161, "line\nbreak", "rtl\u202eoverride"])
def test_rejects_bad_organizations(org: str) -> None:
    with pytest.raises(TargetError) as err:
        create_target("Role", org, RAW)
    assert err.value.code == "invalid_organization"


@pytest.mark.parametrize("raw", ["", "   \n\t", "x" * 200_001, "bad\x07control", "nul\x00byte", "lone\ud800"])
def test_rejects_bad_raw_text(raw: str) -> None:
    with pytest.raises(TargetError) as err:
        create_target("Role", "Org", raw)
    assert err.value.code == "invalid_raw_text"


def test_target_error_is_a_domain_error() -> None:
    with pytest.raises(DomainError):
        create_target("", "Org", RAW)


@pytest.mark.parametrize(
    "url",
    [
        "https://example.com/jobs/123?x=1#apply",
        "http://example.com",
        "HTTPS://Example.com/Path",
        "https://example.com:8443/x",
        "https://[2001:db8::1]/x",
    ],
)
def test_accepts_display_urls(url: str) -> None:
    assert create_target("Role", "Org", RAW, url).source_url == url


def test_missing_or_blank_url_is_none() -> None:
    assert create_target("Role", "Org", RAW).source_url is None
    assert create_target("Role", "Org", RAW, "   ").source_url is None


@pytest.mark.parametrize(
    "url",
    [
        "javascript:alert(1)",
        "JavaScript://example.com/%0aalert(1)",
        "data:text/html,<script>alert(1)</script>",
        "ftp://example.com/x",
        "file:///etc/passwd",
        "example.com/jobs",
        "//example.com/x",
        "not a url",
        "https://",
        "https:///path-only",
        "https://ex ample.com/x",
        "https://user:pass@example.com/x",
        "https://user@example.com/x",
        "https://example.com\\@evil.com/x",
        "https://example.com/\x00",
        "https://example.com/\nx",
        "https://example.com/\u202e",
        "https://[::1/x",
        "https://example.com:99999/x",
        "https://example.com/" + "a" * 2_000,
    ],
)
def test_rejects_unsafe_or_invalid_urls(url: str) -> None:
    with pytest.raises(TargetError) as err:
        create_target("Role", "Org", RAW, url)
    assert err.value.code == "invalid_source_url"


def test_revision_is_a_new_version_and_parent_is_unchanged() -> None:
    one = create_target("Shop assistant", "Local Employer", RAW, "https://example.com/posting")
    before = copy.deepcopy(one)
    two = revise_target(one, "New title", "Different organization", "New requirements")
    three = revise_target(two, "New title", "Different organization", "Newer requirements")
    assert one == before
    assert len({one.id, two.id, three.id}) == 3
    assert (two.parent_id, two.root_id) == (one.id, one.id)
    assert (three.parent_id, three.root_id) == (two.id, one.id)
    assert (two.title, two.organization, two.source_url) == ("New title", "Different organization", None)
    assert two.raw_sha256 == hashlib.sha256(b"New requirements").hexdigest()


def test_revision_is_validated_like_a_new_target() -> None:
    one = create_target("Role", "Org", RAW)
    with pytest.raises(TargetError) as err:
        revise_target(one, "Role", "Org", "   ")
    assert err.value.code == "invalid_raw_text"


@dataclass(frozen=True)
class Draft:
    id: UUID
    target_id: UUID | None
    status: str


def test_approved_drafts_on_earlier_versions_need_reset() -> None:
    one = create_target("Role", "Org", RAW)
    two = revise_target(one, "Role", "Org", "Revised text.")
    three = revise_target(two, "Role", "Org", "Revised again.")
    on_one, on_two, on_three = (Draft(uuid4(), t.id, "approved") for t in (one, two, three))
    drafts = [
        on_one,
        on_two,
        on_three,
        Draft(uuid4(), one.id, "draft"),
        Draft(uuid4(), one.id, "rejected"),
        Draft(uuid4(), None, "approved"),
        Draft(uuid4(), uuid4(), "approved"),
    ]
    lineage = [one.id, two.id, three.id]
    assert drafts_needing_reset(lineage, three.id, drafts) == (on_one.id, on_two.id)
    assert drafts_needing_reset(lineage, three.id, []) == ()
