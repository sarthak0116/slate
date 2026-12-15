from collections.abc import Callable

import pytest

from slate.links.safe_fetch import MAX_BYTES, RawResponse, read_capped, safe_fetch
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


# Final review fixes


@pytest.mark.parametrize(
    "ip",
    [
        "64:ff9b::7f00:1",
        "64:ff9b::a9fe:a9fe",
        "64:ff9b:1::a00:1",
        "2002:7f00:1::",
        "::7f00:1",
        "fec0::1",
        "2001:0:4136:e378:8000:63bf:3fff:fdd2",
    ],
)
def test_ipv6_forms_of_internal_ipv4_are_refused(ip: str) -> None:
    with pytest.raises(LinkError) as err:
        safe_fetch("https://evil.example/job", resolve=lambda h: [ip], open_ip=never)
    assert err.value.code == "link_not_allowed"


def test_public_ipv6_is_allowed() -> None:
    page = safe_fetch(
        "https://v6.example/", resolve=lambda h: ["2606:4700:4700::1111"], open_ip=lambda *a: ok()
    )
    assert page.body == b"hello"


def test_body_read_stops_at_the_deadline() -> None:
    clock = iter(range(0, 1000))
    chunks = iter([b"a"] * 50)

    def read(n: int) -> bytes:
        return next(chunks, b"")

    with pytest.raises(TimeoutError):
        read_capped(read, deadline=5, now=lambda: next(clock), set_timeout=lambda t: None)


def test_body_read_returns_everything_before_the_deadline() -> None:
    parts = iter([b"ab", b"cd", b""])
    assert (
        read_capped(lambda n: next(parts), deadline=100, now=lambda: 0, set_timeout=lambda t: None) == b"abcd"
    )


def test_a_redirect_to_a_refused_host_is_never_contacted() -> None:
    pages = {"lnkd.example/1": redirect("https://www.linkedin.com/jobs/view/9")}
    contacted: list[str] = []

    def open_ip(ip: str, host: str, target: str, timeout: float) -> RawResponse:
        contacted.append(host)
        return pages[f"{host}{target}"]

    with pytest.raises(LinkError) as err:
        safe_fetch(
            "https://lnkd.example/1",
            resolve=public,
            open_ip=open_ip,
            allow_host=lambda h: not h.endswith("linkedin.com"),
        )
    assert err.value.code == "link_not_allowed" and contacted == ["lnkd.example"]


def test_non_ascii_paths_are_percent_encoded() -> None:
    seen: list[str] = []

    def open_ip(ip: str, host: str, target: str, timeout: float) -> RawResponse:
        seen.append(target)
        return ok()

    safe_fetch("https://example.com/jobs/é?q=नौकरी", resolve=public, open_ip=open_ip)
    assert seen == ["/jobs/%C3%A9?q=%E0%A4%A8%E0%A5%8C%E0%A4%95%E0%A4%B0%E0%A5%80"]


def test_unicode_host_is_idna_encoded() -> None:
    hosts: list[str] = []
    safe_fetch(
        "https://bücher.example/x", resolve=lambda h: hosts.append(h) or [PUBLIC], open_ip=lambda *a: ok()
    )
    assert hosts == ["xn--bcher-kva.example"]
