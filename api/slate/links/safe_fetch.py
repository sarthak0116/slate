"""Fetch a user-supplied URL without letting it reach anything but the public internet (SSRF).

https on port 443 only, no credentials in the URL, at most 2,048 characters. Every address the host
resolves to must be public, and the connection goes to the address that was checked, so DNS rebinding
can't swap it. Redirects are followed by hand, at most 3, each checked the same way. 10 seconds in all,
2 MB at most, no cookies, a fixed User-Agent."""

import http.client
import ipaddress
import socket
import ssl
import time
import urllib.parse
from collections.abc import Callable, Mapping
from dataclasses import dataclass

from slate.links.types import FetchedPage, LinkError

MAX_URL = 2048
MAX_BYTES = 2_000_000
MAX_REDIRECTS = 3
TOTAL_SECONDS = 10.0
USER_AGENT = "Mozilla/5.0 (compatible; Slate-job-check)"


@dataclass(frozen=True)
class RawResponse:
    status: int
    headers: Mapping[str, str]  # lower-cased names
    body: bytes


Resolve = Callable[[str], list[str]]
OpenIp = Callable[[str, str, str, float], RawResponse]


def system_resolve(host: str) -> list[str]:
    try:
        infos = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except (socket.gaierror, UnicodeError):
        return []
    return list(dict.fromkeys(str(info[4][0]) for info in infos))


def is_public(address: str) -> bool:
    try:
        ip = ipaddress.ip_address(address.split("%")[0])
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return ip.is_global and not ip.is_multicast


class _PinnedHTTPS(http.client.HTTPSConnection):
    """An HTTPS connection to a fixed IP that still verifies the certificate for the host name."""

    def __init__(self, ip: str, host: str, timeout: float) -> None:
        super().__init__(host, 443, timeout=timeout, context=ssl.create_default_context())
        self._ip = ip

    def connect(self) -> None:
        sock = socket.create_connection((self._ip, 443), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)  # type: ignore[attr-defined]


def https_open_ip(ip: str, host: str, target: str, timeout: float) -> RawResponse:
    connection = _PinnedHTTPS(ip, host, timeout)
    try:
        connection.request("GET", target, headers={"Host": host, "User-Agent": USER_AGENT, "Accept": "*/*"})
        response = connection.getresponse()
        body = response.read(MAX_BYTES + 1)
        headers = {name.lower(): value for name, value in response.getheaders()}
        return RawResponse(response.status, headers, body)
    finally:
        connection.close()


def _checked(url: str) -> tuple[str, str]:
    """(host, target) for a URL that may be fetched, or LinkError."""
    if len(url) > MAX_URL:
        raise LinkError.not_allowed()
    try:
        parts = urllib.parse.urlsplit(url)
        port = parts.port
    except ValueError:
        raise LinkError.not_allowed() from None
    if parts.scheme != "https" or not parts.hostname or parts.username or parts.password:
        raise LinkError.not_allowed()
    if port not in (None, 443):
        raise LinkError.not_allowed()
    target = parts.path or "/"
    if parts.query:
        target += "?" + parts.query
    return parts.hostname, target


def safe_fetch(
    url: str, *, resolve: Resolve = system_resolve, open_ip: OpenIp = https_open_ip
) -> FetchedPage:
    deadline = time.monotonic() + TOTAL_SECONDS
    current = url
    for _ in range(MAX_REDIRECTS + 1):
        host, target = _checked(current)
        addresses = resolve(host)
        if not addresses:
            raise LinkError.unreadable()
        if not all(is_public(a) for a in addresses):
            raise LinkError.not_allowed()
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise LinkError.unreadable()
        try:
            response = open_ip(addresses[0], host, target, remaining)
        except (OSError, http.client.HTTPException, ssl.SSLError):
            raise LinkError.unreadable() from None
        if response.status in (301, 302, 303, 307, 308) and response.headers.get("location"):
            current = urllib.parse.urljoin(current, response.headers["location"])
            continue
        if response.status != 200:
            raise LinkError.unreadable()
        if len(response.body) > MAX_BYTES:
            raise LinkError.unreadable("That page is too large to read. Paste the description instead.")
        return FetchedPage(current, response.headers.get("content-type", ""), response.body)
    raise LinkError.unreadable()
