from __future__ import annotations

import asyncio
import os
import subprocess
import tempfile
from collections.abc import Callable
from typing import Any

from agent.runtime.constants import (
    DEFAULT_EXECUTION_TIMEOUT,
    DEFAULT_SANDBOX_PROVIDER,
    SANDBOX_PROVIDERS,
)
from agent.utils.sandbox_state import (
    SandboxBackendProxy,
    get_sandbox,
    pop_sandbox,
    register_sandbox,
)

ProviderFactory = Callable[[str, dict[str, Any] | None, str | None], Any]


class LocalSandboxBackend:
    provider = "local"

    def __init__(self, thread_id: str, workdir: str | None = None):
        self.thread_id = thread_id
        self.workdir = workdir or os.path.join(
            tempfile.gettempdir(), "open-swe-sandboxes", thread_id
        )
        self.sandbox_id = f"local-{thread_id}"

    def ping(self) -> bool:
        return os.path.isdir(self.workdir)

    def reconnect(self) -> bool:
        os.makedirs(self.workdir, exist_ok=True)
        return True

    def execute(self, command: str, timeout: int | float | None = None) -> dict[str, Any]:
        if not self.ping():
            self.reconnect()
        limit = timeout if timeout is not None else DEFAULT_EXECUTION_TIMEOUT
        try:
            completed = subprocess.run(
                command,
                shell=True,
                cwd=self.workdir,
                capture_output=True,
                text=True,
                timeout=limit,
            )
        except subprocess.TimeoutExpired:
            return {
                "stdout": "",
                "stderr": f"Command timed out after {limit}s",
                "exit_code": 124,
            }
        return {
            "stdout": completed.stdout,
            "stderr": completed.stderr,
            "exit_code": completed.returncode,
        }

    def close(self) -> None:
        return None


class RemoteSandboxBackend:
    def __init__(self, provider: str, sandbox_id: str, inner: Any):
        self.provider = provider
        self.sandbox_id = sandbox_id
        self.inner = inner

    def ping(self) -> bool:
        ping = getattr(self.inner, "ping", None)
        if callable(ping):
            try:
                return bool(ping())
            except Exception:
                return False
        return True

    def reconnect(self) -> bool:
        reconnect = getattr(self.inner, "reconnect", None)
        if callable(reconnect):
            try:
                return bool(reconnect())
            except Exception:
                return False
        return self.ping()

    def execute(self, command: str, timeout: int | float | None = None) -> dict[str, Any]:
        execute = getattr(self.inner, "execute", None) or getattr(self.inner, "aexecute", None)
        if not callable(execute):
            raise RuntimeError(f"{self.provider} sandbox backend cannot execute commands")
        result = execute(command)
        if asyncio.iscoroutine(result):
            result = asyncio.run(result)
        if isinstance(result, dict):
            return {
                "stdout": str(result.get("output", result.get("stdout", ""))),
                "stderr": str(result.get("stderr", "")),
                "exit_code": int(result.get("exit_code", 0)),
            }
        return {"stdout": str(result), "stderr": "", "exit_code": 0}

    def close(self) -> None:
        close = getattr(self.inner, "close", None)
        if callable(close):
            close()


def _require_env(name: str, provider: str) -> None:
    if not os.environ.get(name):
        raise RuntimeError(f"Sandbox provider '{provider}' requires {name}")


def _create_local(thread_id: str, repo: dict[str, Any] | None, github_token: str | None) -> Any:
    _ = repo, github_token
    return LocalSandboxBackend(thread_id)


def _create_e2b(thread_id: str, repo: dict[str, Any] | None, github_token: str | None) -> Any:
    _ = repo, github_token
    _require_env("E2B_API_KEY", "e2b")
    try:
        from e2b import Sandbox
        from langchain_e2b import E2BSandbox

        sandbox = Sandbox.create(timeout=1800)
        inner = E2BSandbox(sandbox=sandbox)
    except Exception as exc:
        raise RuntimeError(f"Failed to create e2b sandbox for {thread_id}: {exc}") from exc
    return RemoteSandboxBackend("e2b", getattr(sandbox, "sandbox_id", f"e2b-{thread_id}"), inner)


def _create_modal(thread_id: str, repo: dict[str, Any] | None, github_token: str | None) -> Any:
    _ = repo, github_token
    try:
        import modal
        from langchain_modal import ModalSandbox

        app = modal.App.lookup("open-swe", create_if_missing=True)
        sandbox = modal.Sandbox.create(app=app)
        inner = ModalSandbox(sandbox=sandbox)
    except Exception as exc:
        raise RuntimeError(f"Failed to create modal sandbox for {thread_id}: {exc}") from exc
    return RemoteSandboxBackend("modal", getattr(sandbox, "object_id", f"modal-{thread_id}"), inner)


def _create_runloop(thread_id: str, repo: dict[str, Any] | None, github_token: str | None) -> Any:
    _ = repo, github_token
    _require_env("RUNLOOP_API_KEY", "runloop")
    try:
        from langchain_runloop import RunloopSandbox
        from runloop_api_client import Runloop

        client = Runloop(bearer_token=os.environ["RUNLOOP_API_KEY"])
        devbox = client.devboxes.create()
        inner = RunloopSandbox(devbox=devbox)
    except Exception as exc:
        raise RuntimeError(f"Failed to create runloop sandbox for {thread_id}: {exc}") from exc
    return RemoteSandboxBackend("runloop", getattr(devbox, "id", f"runloop-{thread_id}"), inner)


def _create_langsmith(thread_id: str, repo: dict[str, Any] | None, github_token: str | None) -> Any:
    _ = repo, github_token
    _require_env("LANGSMITH_API_KEY", "langsmith")
    try:
        from langsmith.sandbox import AsyncSandboxClient

        async def create():
            client = AsyncSandboxClient()
            try:
                return await client.create_sandbox()
            finally:
                await client.aclose()

        sandbox = asyncio.run(create())
        inner = getattr(sandbox, "backend", sandbox)
    except Exception as exc:
        raise RuntimeError(f"Failed to create langsmith sandbox for {thread_id}: {exc}") from exc
    sandbox_id = getattr(sandbox, "id", getattr(sandbox, "sandbox_id", f"langsmith-{thread_id}"))
    return RemoteSandboxBackend("langsmith", str(sandbox_id), inner)


def _create_daytona(thread_id: str, repo: dict[str, Any] | None, github_token: str | None) -> Any:
    _ = repo, github_token
    _require_env("DAYTONA_API_KEY", "daytona")
    try:
        pass  # type: ignore[attr-defined]
    except Exception as exc:
        raise RuntimeError(
            f"Failed to create daytona sandbox for {thread_id}: daytona integration unavailable ({exc})"
        ) from exc
    raise RuntimeError(
        f"daytona sandbox creation is not supported for {thread_id} in this configuration"
    )


PROVIDER_FACTORIES: dict[str, ProviderFactory] = {
    "local": _create_local,
    "langsmith": _create_langsmith,
    "e2b": _create_e2b,
    "modal": _create_modal,
    "daytona": _create_daytona,
    "runloop": _create_runloop,
}


def register_provider_factory(name: str, factory: ProviderFactory) -> None:
    if name not in SANDBOX_PROVIDERS:
        raise ValueError(f"Unknown sandbox provider: {name}")
    PROVIDER_FACTORIES[name] = factory


def resolve_sandbox_provider(configurable: dict[str, Any] | None = None) -> str:
    configurable = configurable or {}
    provider = configurable.get("sandbox_provider") or os.environ.get("SANDBOX_PROVIDER")
    provider = str(provider).strip().lower() if provider else DEFAULT_SANDBOX_PROVIDER
    if provider not in SANDBOX_PROVIDERS:
        raise ValueError(f"Unknown sandbox provider: {provider}")
    return provider


def ensure_sandbox_for_thread(
    thread_id: str,
    *,
    configurable: dict[str, Any] | None = None,
    provider: str | None = None,
    repo: dict[str, Any] | None = None,
    github_token: str | None = None,
) -> SandboxBackendProxy:
    selected = provider or resolve_sandbox_provider(configurable)
    existing = get_sandbox(thread_id)
    if existing is not None and existing.provider == selected:
        if existing.ping():
            return existing
        if existing.reconnect():
            return existing
        pop_sandbox(thread_id)

    factory = PROVIDER_FACTORIES.get(selected)
    if factory is None:
        raise ValueError(f"Unknown sandbox provider: {selected}")

    backend = factory(thread_id, repo, github_token)
    sandbox_id = str(
        getattr(backend, "sandbox_id", None)
        or getattr(backend, "id", None)
        or f"{selected}-{thread_id}"
    )
    proxy = SandboxBackendProxy(provider=selected, sandbox_id=sandbox_id, backend=backend)
    register_sandbox(thread_id, proxy)
    return proxy
