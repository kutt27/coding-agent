from __future__ import annotations

from typing import Any

from langchain.tools import ToolRuntime


def runtime_configurable(runtime: ToolRuntime | None) -> dict[str, Any]:
    if runtime is None:
        return {}
    config = getattr(runtime, "config", None) or {}
    configurable = config.get("configurable") if isinstance(config, dict) else None
    return dict(configurable) if isinstance(configurable, dict) else {}


def runtime_thread_id(runtime: ToolRuntime | None) -> str:
    thread_id = runtime_configurable(runtime).get("thread_id")
    if not thread_id:
        raise ValueError("No thread_id available in runtime config")
    return str(thread_id)


def repo_from_runtime(runtime: ToolRuntime | None) -> dict[str, str] | None:
    repo = runtime_configurable(runtime).get("repo")
    if isinstance(repo, dict):
        owner = repo.get("owner")
        name = repo.get("name")
        if owner and name:
            return {"owner": str(owner), "name": str(name), "fullName": f"{owner}/{name}"}
    if isinstance(repo, str) and "/" in repo:
        owner, name = repo.split("/", 1)
        return {"owner": owner, "name": name, "fullName": repo}
    return None


def require_owner_repo(
    owner: str | None,
    repo: str | None,
    runtime: ToolRuntime | None,
) -> tuple[str, str]:
    if owner and repo:
        return owner, repo
    repository = repo_from_runtime(runtime)
    if repository:
        return repository["owner"], repository["name"]
    raise ValueError("owner and repo are required")
