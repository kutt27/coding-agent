from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass
class SandboxBackendProxy:
    """In-process handle to a thread's sandbox backend."""

    provider: str
    sandbox_id: str
    backend: Any

    def ping(self) -> bool:
        ping = getattr(self.backend, "ping", None)
        if callable(ping):
            try:
                return bool(ping())
            except Exception:
                return False
        return True

    def reconnect(self) -> bool:
        reconnect = getattr(self.backend, "reconnect", None)
        if callable(reconnect):
            try:
                return bool(reconnect())
            except Exception:
                return False
        return self.ping()

    def execute(self, command: str, timeout: int | None = None) -> dict[str, Any]:
        return self.backend.execute(command, timeout=timeout)

    def close(self) -> None:
        close = getattr(self.backend, "close", None)
        if callable(close):
            close()


SANDBOX_BACKENDS: dict[str, SandboxBackendProxy] = {}


def register_sandbox(thread_id: str, proxy: SandboxBackendProxy) -> None:
    SANDBOX_BACKENDS[thread_id] = proxy


def get_sandbox(thread_id: str) -> SandboxBackendProxy | None:
    return SANDBOX_BACKENDS.get(thread_id)


def pop_sandbox(thread_id: str) -> SandboxBackendProxy | None:
    return SANDBOX_BACKENDS.pop(thread_id, None)


def clear_sandboxes() -> None:
    SANDBOX_BACKENDS.clear()
