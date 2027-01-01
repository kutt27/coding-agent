from __future__ import annotations

from typing import Any

import httpx

from agent.utils import langgraph_client as lg

GITHUB_API = "https://api.github.com"


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=30.0)


def _finding_line(finding: dict[str, Any]) -> int | None:
    line = finding.get("startLine")
    if line is None:
        line = finding.get("endLine")
    return int(line) if line is not None else None


def _comment_body(finding: dict[str, Any]) -> str:
    severity = str(finding.get("severity", "info")).upper()
    title = finding.get("title", "")
    description = finding.get("description", "")
    body = f"**[{severity}] {title}**\n\n{description}"
    if finding.get("suggestion"):
        body += f"\n\nSuggestion: {finding['suggestion']}"
    return body


def build_review_payload(
    findings: list[dict[str, Any]],
    summary: str = "Open SWE review",
) -> dict[str, Any]:
    comments: list[dict[str, Any]] = []
    for finding in findings:
        if finding.get("status") not in (None, "open"):
            continue
        file_path = finding.get("file")
        line = _finding_line(finding)
        if not file_path or line is None:
            continue
        if finding.get("inDiff") is False:
            continue
        comments.append(
            {
                "path": str(file_path).lstrip("/"),
                "line": line,
                "side": str(finding.get("side") or "RIGHT").upper(),
                "body": _comment_body(finding),
            }
        )
    return {"body": summary, "event": "COMMENT", "comments": comments}


async def publish_review_to_github(
    *,
    owner: str,
    repo: str,
    pr_number: int,
    findings: list[dict[str, Any]],
    summary: str,
    token: str,
    transport: httpx.AsyncBaseTransport | None = None,
) -> dict[str, Any]:
    payload = build_review_payload(findings, summary)
    async with httpx.AsyncClient(timeout=30.0, transport=transport) as client:
        response = await client.post(
            f"{GITHUB_API}/repos/{owner}/{repo}/pulls/{pr_number}/reviews",
            headers={
                "Authorization": f"Bearer {token}",
                "Accept": "application/vnd.github+json",
            },
            json=payload,
        )
    if response.status_code not in (200, 201):
        return {
            "ok": False,
            "status": response.status_code,
            "error": response.text[:1000],
        }
    data = response.json() if response.content else {}
    return {
        "ok": True,
        "status": response.status_code,
        "review_id": data.get("id"),
        "comments": len(payload["comments"]),
    }


async def mark_review_published(thread_id: str, review_id: Any = None) -> None:
    metadata = await lg.get_thread_metadata(thread_id)
    metadata["review_status"] = "completed"
    if review_id is not None:
        metadata["review_id"] = review_id
    await lg.update_thread_metadata(thread_id, metadata)
