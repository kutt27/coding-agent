from __future__ import annotations

import json
import uuid
from typing import Any

import httpx
from langchain.tools import ToolRuntime, tool

from agent.tools._context import repo_from_runtime, runtime_configurable, runtime_thread_id
from agent.utils import langgraph_client as lg
from agent.utils.auth import resolve_github_token

GITHUB_API = "https://api.github.com"


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=30.0)


def _error(exc: Exception) -> str:
    return json.dumps({"error": str(exc)})


async def _load_findings(thread_id: str) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    metadata = await lg.get_thread_metadata(thread_id)
    raw = metadata.get("findings")
    findings = [dict(item) for item in raw] if isinstance(raw, list) else []
    return metadata, findings


async def _store_findings(thread_id: str, metadata: dict[str, Any], findings: list[dict[str, Any]]) -> None:
    metadata["findings"] = findings
    await lg.update_thread_metadata(thread_id, metadata)


@tool
async def add_finding(
    severity: str,
    confidence: str,
    category: str,
    title: str,
    description: str,
    file: str,
    runtime: ToolRuntime,
    start_line: int | None = None,
    end_line: int | None = None,
    side: str = "RIGHT",
    suggestion: str | None = None,
    diff_hunk: str | None = None,
) -> str:
    """Add a review finding to the current review thread."""
    try:
        thread_id = runtime_thread_id(runtime)
        metadata, findings = await _load_findings(thread_id)
        finding = {
            "id": uuid.uuid4().hex,
            "severity": severity,
            "confidence": confidence,
            "category": category,
            "title": title,
            "description": description,
            "file": file,
            "startLine": start_line,
            "endLine": end_line,
            "side": side,
            "status": "open",
            "suggestion": suggestion,
            "diffHunk": diff_hunk,
            "inDiff": True,
        }
        findings.append(finding)
        await _store_findings(thread_id, metadata, findings)
        return json.dumps(finding)
    except Exception as exc:
        return _error(exc)


@tool
async def update_finding(finding_id: str, status: str, runtime: ToolRuntime) -> str:
    """Update the status of a review finding (open, resolved, dismissed)."""
    try:
        thread_id = runtime_thread_id(runtime)
        metadata, findings = await _load_findings(thread_id)
        for finding in findings:
            if finding.get("id") == finding_id:
                finding["status"] = status
                await _store_findings(thread_id, metadata, findings)
                return json.dumps(finding)
        return json.dumps({"error": f"Finding {finding_id} not found"})
    except Exception as exc:
        return _error(exc)


@tool
async def list_findings(runtime: ToolRuntime) -> str:
    """List all review findings for the current thread."""
    try:
        thread_id = runtime_thread_id(runtime)
        _, findings = await _load_findings(thread_id)
        return json.dumps({"findings": findings})
    except Exception as exc:
        return _error(exc)


@tool
async def publish_review(runtime: ToolRuntime) -> str:
    """Publish the collected findings as a review on the current pull request."""
    try:
        configurable = runtime_configurable(runtime)
        thread_id = runtime_thread_id(runtime)
        repo = repo_from_runtime(runtime)
        pr_number = configurable.get("pr_number")
        if not repo or not pr_number:
            return json.dumps({"error": "repo and pr_number are required to publish a review"})

        metadata, findings = await _load_findings(thread_id)
        token = await resolve_github_token(configurable)
        summary = metadata.get("review_summary") or "Open SWE review"
        comments = []
        for finding in findings:
            if finding.get("status") != "open":
                continue
            line = finding.get("startLine") or finding.get("endLine")
            if not finding.get("file") or not line:
                continue
            body = f"**[{finding.get('severity', 'info')}] {finding.get('title', '')}**\n\n{finding.get('description', '')}"
            if finding.get("suggestion"):
                body += f"\n\nSuggestion: {finding['suggestion']}"
            comments.append(
                {
                    "path": finding["file"],
                    "line": line,
                    "side": finding.get("side", "RIGHT"),
                    "body": body,
                }
            )

        payload: dict[str, Any] = {
            "body": summary,
            "event": "COMMENT",
            "comments": comments,
        }
        async with _client() as client:
            response = await client.post(
                f"{GITHUB_API}/repos/{repo['owner']}/{repo['name']}/pulls/{pr_number}/reviews",
                headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/vnd.github+json",
                },
                json=payload,
            )
        if response.status_code not in (200, 201):
            return json.dumps(
                {"error": f"GitHub returned {response.status_code}", "details": response.text[:1000]}
            )

        metadata["review_status"] = "completed"
        await _store_findings(thread_id, metadata, findings)
        return json.dumps({"ok": True, "comments": len(comments)})
    except Exception as exc:
        return _error(exc)
