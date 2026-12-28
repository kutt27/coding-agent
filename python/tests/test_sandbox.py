from __future__ import annotations

import shutil
from pathlib import Path

import pytest

from agent.utils.github_proxy import github_proxy_env
from agent.utils.sandbox import (
    PROVIDER_FACTORIES,
    LocalSandboxBackend,
    ensure_sandbox_for_thread,
    register_provider_factory,
    resolve_sandbox_provider,
)
from agent.utils.sandbox_state import (
    SANDBOX_BACKENDS,
    SandboxBackendProxy,
    clear_sandboxes,
    get_sandbox,
    pop_sandbox,
)


@pytest.fixture(autouse=True)
def _clean_registry():
    saved_factories = dict(PROVIDER_FACTORIES)
    clear_sandboxes()
    yield
    clear_sandboxes()
    PROVIDER_FACTORIES.clear()
    PROVIDER_FACTORIES.update(saved_factories)


def _make_local(thread_id: str, tmp_path: Path) -> LocalSandboxBackend:
    return LocalSandboxBackend(thread_id, workdir=str(tmp_path / "sandbox"))


def test_resolve_sandbox_provider(monkeypatch):
    monkeypatch.delenv("SANDBOX_PROVIDER", raising=False)
    assert resolve_sandbox_provider() == "local"
    assert resolve_sandbox_provider({"sandbox_provider": "e2b"}) == "e2b"

    monkeypatch.setenv("SANDBOX_PROVIDER", "modal")
    assert resolve_sandbox_provider() == "modal"

    with pytest.raises(ValueError, match="Unknown sandbox provider"):
        resolve_sandbox_provider({"sandbox_provider": "nope"})


def test_local_backend_lifecycle_and_execute(tmp_path):
    sandbox_dir = tmp_path / "work"
    backend = LocalSandboxBackend("thread-1", workdir=str(sandbox_dir))

    assert backend.sandbox_id == "local-thread-1"
    assert backend.ping() is False

    assert backend.reconnect() is True
    assert backend.ping() is True

    result = backend.execute("echo hello")
    assert result["exit_code"] == 0
    assert "hello" in result["stdout"]

    failing = backend.execute("exit 3")
    assert failing["exit_code"] == 3

    slow = backend.execute("sleep 1", timeout=0.05)
    assert slow["exit_code"] == 124
    assert "timed out" in slow["stderr"]

    shutil.rmtree(sandbox_dir)
    assert backend.ping() is False
    assert backend.execute("pwd")["exit_code"] == 0


def test_ensure_sandbox_creates_and_reuses(tmp_path):
    created: list[str] = []

    def factory(thread_id, repo, github_token):
        created.append(thread_id)
        return _make_local(thread_id, tmp_path)

    register_provider_factory("e2b", factory)
    config = {"sandbox_provider": "e2b"}

    first = ensure_sandbox_for_thread("thread-1", configurable=config)
    assert isinstance(first, SandboxBackendProxy)
    assert first.provider == "e2b"
    assert first.sandbox_id == "local-thread-1"
    assert created == ["thread-1"]
    assert get_sandbox("thread-1") is first

    second = ensure_sandbox_for_thread("thread-1", configurable=config)
    assert second is first
    assert created == ["thread-1"]


def test_ensure_sandbox_reconnects_or_recreates(tmp_path):
    calls: list[str] = []

    class FlakyBackend:
        sandbox_id = "flaky-1"

        def __init__(self, reconnect_ok: bool):
            self.reconnect_ok = reconnect_ok

        def ping(self) -> bool:
            return False

        def reconnect(self) -> bool:
            calls.append("reconnect")
            return self.reconnect_ok

    reconnectable = FlakyBackend(True)

    def factory_reconnect(thread_id, repo, github_token):
        return reconnectable

    register_provider_factory("modal", factory_reconnect)
    proxy = ensure_sandbox_for_thread("t1", configurable={"sandbox_provider": "modal"})
    same = ensure_sandbox_for_thread("t1", configurable={"sandbox_provider": "modal"})
    assert same is proxy
    assert calls == ["reconnect"]

    # Now reconnect fails -> old proxy is dropped and a new backend is created.
    reconnectable.reconnect_ok = False
    replacement = FlakyBackend(False)
    replacement.sandbox_id = "replacement-1"
    register_provider_factory("modal", lambda *args: replacement)
    new_proxy = ensure_sandbox_for_thread("t1", configurable={"sandbox_provider": "modal"})
    assert new_proxy is not proxy
    assert new_proxy.sandbox_id == "replacement-1"


def test_provider_switch_replaces_existing(tmp_path):
    register_provider_factory("e2b", lambda thread_id, *_: _make_local(thread_id, tmp_path))
    register_provider_factory("modal", lambda thread_id, *_: _make_local(thread_id, tmp_path))

    first = ensure_sandbox_for_thread("t1", configurable={"sandbox_provider": "e2b"})
    second = ensure_sandbox_for_thread("t1", configurable={"sandbox_provider": "modal"})
    assert first is not second
    assert second.provider == "modal"
    assert SANDBOX_BACKENDS["t1"] is second


def test_remote_providers_require_credentials(monkeypatch):
    for var in ("E2B_API_KEY", "RUNLOOP_API_KEY", "LANGSMITH_API_KEY", "DAYTONA_API_KEY"):
        monkeypatch.delenv(var, raising=False)

    with pytest.raises(RuntimeError, match="E2B_API_KEY"):
        ensure_sandbox_for_thread("t1", provider="e2b")
    with pytest.raises(RuntimeError, match="RUNLOOP_API_KEY"):
        ensure_sandbox_for_thread("t1", provider="runloop")
    with pytest.raises(RuntimeError, match="LANGSMITH_API_KEY"):
        ensure_sandbox_for_thread("t1", provider="langsmith")
    with pytest.raises(RuntimeError, match="DAYTONA_API_KEY"):
        ensure_sandbox_for_thread("t1", provider="daytona")


def test_registry_pop_and_clear(tmp_path):
    register_provider_factory("e2b", lambda thread_id, *_: _make_local(thread_id, tmp_path))
    ensure_sandbox_for_thread("t1", configurable={"sandbox_provider": "e2b"})
    popped = pop_sandbox("t1")
    assert popped is not None
    assert pop_sandbox("t1") is None
    assert get_sandbox("t1") is None


def test_github_proxy_env():
    assert github_proxy_env(None) == {}
    assert github_proxy_env("ghp_token", provider="local") == {
        "GH_TOKEN": "ghp_token",
        "GITHUB_TOKEN": "ghp_token",
    }
    proxied = github_proxy_env("ghp_token", provider="langsmith")
    assert proxied["GH_TOKEN"] == "dummy"
    assert proxied["GITHUB_TOKEN"] == "dummy"
    assert proxied["OPEN_SWE_GITHUB_PROXY_TOKEN"] == "ghp_token"
