from __future__ import annotations

import base64
import json
import os
from typing import Any

import httpx
from langchain.tools import ToolRuntime, tool

from agent.tools._context import require_owner_repo, runtime_configurable
from agent.utils.auth import resolve_github_token

GITHUB_API = "https://api.github.com"


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=30.0)


def _headers(token: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }


def _error(exc: Exception) -> str:
    return json.dumps({"error": str(exc)})


@tool
async def read_repo_file(
    path: str,
    runtime: ToolRuntime,
    owner: str | None = None,
    repo: str | None = None,
    ref: str | None = None,
) -> str:
    """Read a file (or list a directory) from a GitHub repository."""
    try:
        owner, repo = require_owner_repo(owner, repo, runtime)
        token = await resolve_github_token(runtime_configurable(runtime))
        params = {"ref": ref} if ref else None
        async with _client() as client:
            response = await client.get(
                f"{GITHUB_API}/repos/{owner}/{repo}/contents/{path}",
                headers=_headers(token),
                params=params,
            )
        if response.status_code != 200:
            return json.dumps(
                {"error": f"GitHub returned {response.status_code}", "details": response.text[:1000]}
            )
        data = response.json()
        if isinstance(data, list):
            return json.dumps(
                {
                    "path": path,
                    "type": "directory",
                    "entries": [entry.get("name") for entry in data],
                }
            )
        content = base64.b64decode(data.get("content", "")).decode("utf-8", errors="replace")
        return json.dumps({"path": path, "sha": data.get("sha"), "content": content[:20000]})
    except Exception as exc:
        return _error(exc)


@tool
async def search_repo_code(
    query: str,
    runtime: ToolRuntime,
    owner: str | None = None,
    repo: str | None = None,
) -> str:
    """Search code in a GitHub repository."""
    try:
        owner, repo = require_owner_repo(owner, repo, runtime)
        token = await resolve_github_token(runtime_configurable(runtime))
        async with _client() as client:
            response = await client.get(
                f"{GITHUB_API}/search/code",
                headers=_headers(token),
                params={"q": f"{query} repo:{owner}/{repo}", "per_page": 20},
            )
        if response.status_code != 200:
            return json.dumps(
                {"error": f"GitHub returned {response.status_code}", "details": response.text[:1000]}
            )
        items = [
            {"path": item.get("path"), "url": item.get("html_url")}
            for item in response.json().get("items", [])
        ]
        return json.dumps({"query": query, "results": items})
    except Exception as exc:
        return _error(exc)


@tool
async def open_pull_request(
    title: str,
    head: str,
    runtime: ToolRuntime,
    base: str = "main",
    body: str | None = None,
    owner: str | None = None,
    repo: str | None = None,
) -> str:
    """Open a GitHub pull request from a branch that already exists on the remote."""
    try:
        owner, repo = require_owner_repo(owner, repo, runtime)
        token = await resolve_github_token(runtime_configurable(runtime))
        payload: dict[str, Any] = {"title": title, "head": head, "base": base}
        if body is not None:
            payload["body"] = body
        async with _client() as client:
            response = await client.post(
                f"{GITHUB_API}/repos/{owner}/{repo}/pulls",
                headers=_headers(token),
                json=payload,
            )
        if response.status_code not in (200, 201):
            return json.dumps(
                {"error": f"GitHub returned {response.status_code}", "details": response.text[:1000]}
            )
        data = response.json()
        return json.dumps({"number": data.get("number"), "url": data.get("html_url")})
    except Exception as exc:
        return _error(exc)


@tool
async def request_pr_review(
    pull_number: int,
    reviewers: list[str],
    runtime: ToolRuntime,
    owner: str | None = None,
    repo: str | None = None,
) -> str:
    """Request a review on a pull request from the given GitHub logins."""
    try:
        owner, repo = require_owner_repo(owner, repo, runtime)
        token = await resolve_github_token(runtime_configurable(runtime))
        async with _client() as client:
            response = await client.post(
                f"{GITHUB_API}/repos/{owner}/{repo}/pulls/{pull_number}/requested_reviewers",
                headers=_headers(token),
                json={"reviewers": reviewers},
            )
        return json.dumps({"ok": response.status_code < 300, "status": response.status_code})
    except Exception as exc:
        return _error(exc)


@tool
async def reply_to_finding_thread(
    pull_number: int,
    comment_id: int,
    body: str,
    runtime: ToolRuntime,
    owner: str | None = None,
    repo: str | None = None,
) -> str:
    """Reply to a pull request review comment thread."""
    try:
        owner, repo = require_owner_repo(owner, repo, runtime)
        token = await resolve_github_token(runtime_configurable(runtime))
        async with _client() as client:
            response = await client.post(
                f"{GITHUB_API}/repos/{owner}/{repo}/pulls/{pull_number}/comments/{comment_id}/replies",
                headers=_headers(token),
                json={"body": body},
            )
        if response.status_code not in (200, 201):
            return json.dumps(
                {"error": f"GitHub returned {response.status_code}", "details": response.text[:1000]}
            )
        data = response.json()
        return json.dumps({"id": data.get("id"), "url": data.get("html_url")})
    except Exception as exc:
        return _error(exc)


@tool
async def resolve_finding_thread(
    thread_id: str,
    runtime: ToolRuntime,
    owner: str | None = None,
    repo: str | None = None,
) -> str:
    """Resolve a GitHub review comment thread by its GraphQL thread id."""
    try:
        owner, repo = require_owner_repo(owner, repo, runtime)
        token = await resolve_github_token(runtime_configurable(runtime))
        query = (
            "mutation ResolveThread($threadId: ID!) {"
            " resolveReviewThread(input: {threadId: $threadId}) {"
            " thread { id isResolved } } }"
        )
        async with _client() as client:
            response = await client.post(
                f"{GITHUB_API}/graphql",
                headers=_headers(token),
                json={"query": query, "variables": {"threadId": thread_id}},
            )
        if response.status_code != 200:
            return json.dumps(
                {"error": f"GitHub returned {response.status_code}", "details": response.text[:1000]}
            )
        body = response.json()
        if body.get("errors"):
            return json.dumps({"error": "GraphQL error", "details": body["errors"]})
        thread = body["data"]["resolveReviewThread"]["thread"]
        return json.dumps({"ok": True, "resolved": bool(thread.get("isResolved"))})
    except Exception as exc:
        return _error(exc)


@tool
async def report_platform_issue(title: str, body: str, runtime: ToolRuntime) -> str:
    """Report an issue with the Open SWE platform itself."""
    try:
        platform_repo = os.environ.get("PLATFORM_REPO", "langchain-ai/open-swe")
        owner, repo = platform_repo.split("/", 1)
        token = await resolve_github_token(runtime_configurable(runtime))
        async with _client() as client:
            response = await client.post(
                f"{GITHUB_API}/repos/{owner}/{repo}/issues",
                headers=_headers(token),
                json={"title": title, "body": body},
            )
        if response.status_code not in (200, 201):
            return json.dumps(
                {"error": f"GitHub returned {response.status_code}", "details": response.text[:1000]}
            )
        data = response.json()
        return json.dumps({"number": data.get("number"), "url": data.get("html_url")})
    except Exception as exc:
        return _error(exc)
