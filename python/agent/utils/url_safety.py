from __future__ import annotations

import ipaddress
import socket
from collections.abc import Callable
from urllib.parse import urlparse


class UnsafeUrlError(ValueError):
    """Raised when a URL targets a non-public or disallowed destination."""


Resolver = Callable[[str, int], list[str]]


def _default_resolver(host: str, port: int) -> list[str]:
    addresses: list[str] = []
    for info in socket.getaddrinfo(host, port, proto=socket.IPPROTO_TCP):
        addr = info[4][0]
        if addr not in addresses:
            addresses.append(addr)
    return addresses


def validate_url(url: str, *, resolver: Resolver | None = None) -> str:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise UnsafeUrlError("Only http and https URLs are allowed")

    host = parsed.hostname
    if not host:
        raise UnsafeUrlError("URL is missing a hostname")

    lowered = host.lower()
    if (
        lowered == "localhost"
        or lowered.endswith(".localhost")
        or lowered.endswith(".local")
        or lowered.endswith(".internal")
    ):
        raise UnsafeUrlError(f"Blocked host: {host}")

    try:
        literal = ipaddress.ip_address(lowered.strip("[]"))
    except ValueError:
        literal = None

    if literal is not None:
        if not literal.is_global:
            raise UnsafeUrlError(f"Blocked non-public address: {host}")
        return url

    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    resolve = resolver or _default_resolver
    try:
        addresses = resolve(host, port)
    except OSError as exc:
        raise UnsafeUrlError(f"Could not resolve host: {host}") from exc

    if not addresses:
        raise UnsafeUrlError(f"Could not resolve host: {host}")

    for address in addresses:
        ip = ipaddress.ip_address(address)
        if not ip.is_global:
            raise UnsafeUrlError(f"Blocked non-public address for {host}: {address}")

    return url
