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

from slate.links.types import REFUSED_SITE, FetchedPage, LinkError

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


_GLOBAL_UNICAST = ipaddress.ip_network("2000::/3")
_NAT64 = (ipaddress.ip_network("64:ff9b::/96"), ipaddress.ip_network("64:ff9b:1::/48"))
_TEREDO = ipaddress.ip_network("2001::/32")


def is_public(address: str) -> bool:
    """A public unicast address. IPv6 forms that carry an IPv4 address (mapped, compatible, NAT64, 6to4)
    are judged by that IPv4 address, so none of them reaches 127.0.0.1 or 169.254.169.254; Teredo and
    anything outside global unicast (site-local fec0::/10 included) are refused."""
    try:
        ip = ipaddress.ip_address(address.split("%")[0])
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address):
        raw = int(ip)
        if ip.ipv4_mapped is not None:
            return is_public(str(ip.ipv4_mapped))
        if raw >> 32 == 0:  # ::a.b.c.d, IPv4-compatible
            return is_public(str(ipaddress.IPv4Address(raw & 0xFFFFFFFF)))
        if any(ip in net for net in _NAT64):
            return is_public(str(ipaddress.IPv4Address(raw & 0xFFFFFFFF)))
        if ip.sixtofour is not None:
            return is_public(str(ip.sixtofour))
        if ip in _TEREDO or ip not in _GLOBAL_UNICAST:
            return False
    return ip.is_global and not ip.is_multicast


class _PinnedHTTPS(http.client.HTTPSConnection):
    """An HTTPS connection to a fixed IP that still verifies the certificate for the host name."""

    def __init__(self, ip: str, host: str, timeout: float) -> None:
        super().__init__(host, 443, timeout=timeout, context=ssl.create_default_context())
        self._ip = ip

    def connect(self) -> None:
        sock = socket.create_connection((self._ip, 443), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)  # type: ignore[attr-defined]


def read_capped(
    read: Callable[[int], bytes],
    deadline: float,
    now: Callable[[], float] = time.monotonic,
    set_timeout: Callable[[float], None] = lambda t: None,
) -> bytes:
    """The body, at most MAX_BYTES + 1 bytes, read in chunks so the overall deadline holds even against a
    server that sends one byte just inside each socket timeout. Raises TimeoutError past the deadline."""
    parts: list[bytes] = []
    size = 0
    while size <= MAX_BYTES:
        left = deadline - now()
        if left <= 0:
            raise TimeoutError("read deadline")
        set_timeout(left)
        chunk = read(min(65_536, MAX_BYTES + 1 - size))
        if not chunk:
            break
        parts.append(chunk)
        size += len(chunk)
    return b"".join(parts)


def https_open_ip(ip: str, host: str, target: str, timeout: float) -> RawResponse:
    deadline = time.monotonic() + timeout
    connection = _PinnedHTTPS(ip, host, timeout)
    try:
        connection.request("GET", target, headers={"Host": host, "User-Agent": USER_AGENT, "Accept": "*/*"})
        response = connection.getresponse()

        def set_timeout(left: float) -> None:
            if connection.sock is not None:
                connection.sock.settimeout(left)

        body = read_capped(response.read, deadline, set_timeout=set_timeout)
        headers = {name.lower(): value for name, value in response.getheaders()}
        return RawResponse(response.status, headers, body)
    finally:
        connection.close()


_SAFE_PATH = "/%:@!$&'()*+,;=~-._"
_SAFE_QUERY = _SAFE_PATH + "?"


def _checked(url: str) -> tuple[str, str]:
    """(host, target) for a URL that may be fetched, or LinkError. A Unicode host is IDNA-encoded and a
    non-ASCII path or query percent-encoded, as a browser would send them."""
    if len(url) > MAX_URL or any(c.isspace() for c in url):
        raise LinkError.not_allowed()
    try:
        parts = urllib.parse.urlsplit(url)
        port = parts.port
        host = (parts.hostname or "").encode("idna").decode("ascii")
    except (ValueError, UnicodeError):
        raise LinkError.not_allowed() from None
    if parts.scheme != "https" or not host or parts.username or parts.password:
        raise LinkError.not_allowed()
    if port not in (None, 443):
        raise LinkError.not_allowed()
    target = urllib.parse.quote(parts.path or "/", safe=_SAFE_PATH)
    if parts.query:
        target += "?" + urllib.parse.quote(parts.query, safe=_SAFE_QUERY)
    return host, target


def safe_fetch(
    url: str,
    *,
    resolve: Resolve = system_resolve,
    open_ip: OpenIp = https_open_ip,
    allow_host: Callable[[str], bool] | None = None,
) -> FetchedPage:
    """`allow_host` runs on every hop before it is contacted, so a redirect never reaches a refused site."""
    deadline = time.monotonic() + TOTAL_SECONDS
    current = url
    for _ in range(MAX_REDIRECTS + 1):
        host, target = _checked(current)
        if allow_host is not None and not allow_host(host):
            raise LinkError.not_allowed(REFUSED_SITE)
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
        except (OSError, http.client.HTTPException, ssl.SSLError, UnicodeError, ValueError):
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
