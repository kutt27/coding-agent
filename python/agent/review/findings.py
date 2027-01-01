from __future__ import annotations

import uuid
from typing import Any

from agent.utils import langgraph_client as lg

FINDING_STATUSES = ("open", "resolved", "dismissed")


def make_finding(
    *,
    severity: str,
    confidence: str,
    category: str,
    title: str,
    description: str,
    file: str,
    start_line: int | None = None,
    end_line: int | None = None,
    side: str = "RIGHT",
    suggestion: str | None = None,
    diff_hunk: str | None = None,
    in_diff: bool = True,
) -> dict[str, Any]:
    return {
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
        "inDiff": in_diff,
    }


async def load_findings(thread_id: str) -> list[dict[str, Any]]:
    metadata = await lg.get_thread_metadata(thread_id)
    raw = metadata.get("findings")
    return [dict(item) for item in raw] if isinstance(raw, list) else []


async def save_findings(thread_id: str, findings: list[dict[str, Any]]) -> None:
    metadata = await lg.get_thread_metadata(thread_id)
    metadata["findings"] = findings
    await lg.update_thread_metadata(thread_id, metadata)


async def add_finding_to_thread(thread_id: str, finding: dict[str, Any]) -> dict[str, Any]:
    findings = await load_findings(thread_id)
    findings.append(finding)
    await save_findings(thread_id, findings)
    return finding


async def update_finding_status(
    thread_id: str,
    finding_id: str,
    status: str,
) -> dict[str, Any] | None:
    if status not in FINDING_STATUSES:
        raise ValueError(f"Invalid finding status: {status}")
    findings = await load_findings(thread_id)
    for finding in findings:
        if finding.get("id") == finding_id:
            finding["status"] = status
            await save_findings(thread_id, findings)
            return finding
    return None
