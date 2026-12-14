from collections.abc import Callable

import pytest

from slate.links.safe_fetch import MAX_BYTES, RawResponse, safe_fetch
from slate.links.types import LinkError

PUBLIC = "93.184.216.34"


def public(host: str) -> list[str]:
    return [PUBLIC]


def never(ip: str, host: str, target: str, timeout: float) -> RawResponse:
    raise AssertionError("must not connect")


def serve(pages: dict[str, RawResponse]) -> Callable[[str, str, str, float], RawResponse]:
    def open_ip(ip: str, host: str, target: str, timeout: float) -> RawResponse:
        return pages[f"{host}{target}"]

    return open_ip


def ok(body: bytes = b"hello") -> RawResponse:
    return RawResponse(200, {"content-type": "text/html"}, body)


def redirect(to: str) -> RawResponse:
    return RawResponse(302, {"location": to}, b"")


@pytest.mark.parametrize(
    "url",
    [
        "http://example.com/job",
        "https://example.com:8443/job",
        "https://user:pw@example.com/job",
        "https://example.com/" + "a" * 2050,
        "ftp://example.com/x",
        "https:///nohost",
        "not a url",
    ],
)
def test_bad_urls_refused(url: str) -> None:
    with pytest.raises(LinkError) as err:
        safe_fetch(url, resolve=public, open_ip=never)
    assert err.value.code == "link_not_allowed"


@pytest.mark.parametrize(
    "ip",
    [
        "127.0.0.1",
        "10.0.0.5",
        "172.16.1.1",
        "192.168.1.1",
        "169.254.169.254",
        "100.64.0.1",
        "0.0.0.0",
        "::1",
        "fd00::1",
        "fe80::1",
        "224.0.0.1",
        "::ffff:10.0.0.1",
    ],
)
def test_private_addresses_refused(ip: str) -> None:
    with pytest.raises(LinkError) as err:
        safe_fetch("https://evil.example/job", resolve=lambda h: [ip], open_ip=never)
    assert err.value.code == "link_not_allowed"


def test_any_private_ip_among_answers_refuses() -> None:
    with pytest.raises(LinkError):
        safe_fetch("https://evil.example/job", resolve=lambda h: [PUBLIC, "10.0.0.1"], open_ip=never)


def test_unresolvable_host_is_unreadable() -> None:
    with pytest.raises(LinkError) as err:
        safe_fetch("https://nowhere.example/job", resolve=lambda h: [], open_ip=never)
    assert err.value.code == "link_unreadable"


def test_connects_to_the_vetted_ip_with_the_host_name() -> None:
    seen: list[tuple[str, str, str]] = []

    def open_ip(ip: str, host: str, target: str, timeout: float) -> RawResponse:
        seen.append((ip, host, target))
        return ok(b"page")

    page = safe_fetch("https://jobs.example/a/b?x=1", resolve=public, open_ip=open_ip)
    assert seen == [(PUBLIC, "jobs.example", "/a/b?x=1")]
    assert page.body == b"page" and page.url == "https://jobs.example/a/b?x=1"


def test_follows_a_public_redirect_and_reports_the_final_url() -> None:
    pages = {"a.example/1": redirect("https://b.example/2"), "b.example/2": ok(b"done")}
    page = safe_fetch("https://a.example/1", resolve=public, open_ip=serve(pages))
    assert page.body == b"done" and page.url == "https://b.example/2"


def test_redirect_to_private_host_refused() -> None:
    def resolve(host: str) -> list[str]:
        return ["10.0.0.9"] if host == "internal.example" else [PUBLIC]

    pages = {"a.example/1": redirect("https://internal.example/admin")}
    with pytest.raises(LinkError) as err:
        safe_fetch("https://a.example/1", resolve=resolve, open_ip=serve(pages))
    assert err.value.code == "link_not_allowed"


def test_redirect_to_http_refused() -> None:
    pages = {"a.example/1": redirect("http://a.example/2")}
    with pytest.raises(LinkError):
        safe_fetch("https://a.example/1", resolve=public, open_ip=serve(pages))


def test_more_than_3_redirects_refused() -> None:
    pages = {f"a.example/{i}": redirect(f"/{i + 1}") for i in range(5)}
    with pytest.raises(LinkError) as err:
        safe_fetch("https://a.example/0", resolve=public, open_ip=serve(pages))
    assert err.value.code == "link_unreadable"


def test_three_redirects_are_fine() -> None:
    pages = {f"a.example/{i}": redirect(f"/{i + 1}") for i in range(3)} | {"a.example/3": ok(b"end")}
    assert safe_fetch("https://a.example/0", resolve=public, open_ip=serve(pages)).body == b"end"


def test_body_over_cap_refused() -> None:
    pages = {"a.example/": ok(b"x" * (MAX_BYTES + 1))}
    with pytest.raises(LinkError) as err:
        safe_fetch("https://a.example/", resolve=public, open_ip=serve(pages))
    assert err.value.code == "link_unreadable"


def test_error_status_is_unreadable() -> None:
    pages = {"a.example/": RawResponse(404, {}, b"")}
    with pytest.raises(LinkError) as err:
        safe_fetch("https://a.example/", resolve=public, open_ip=serve(pages))
    assert err.value.code == "link_unreadable"
