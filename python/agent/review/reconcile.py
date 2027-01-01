from __future__ import annotations

from typing import Any

from agent.review.findings import load_findings, save_findings


def _finding_line(finding: dict[str, Any]) -> int | None:
    line = finding.get("startLine")
    if line is None:
        line = finding.get("endLine")
    return int(line) if line is not None else None


def reconcile_findings(
    findings: list[dict[str, Any]],
    github_threads: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Sync local findings with GitHub review threads.

    `github_threads` entries have keys: thread_id, comment_id, path, line, resolved.
    """
    updated = [dict(finding) for finding in findings]
    matched_threads: set[str] = set()
    resolved_count = 0

    for thread in github_threads:
        thread_id = str(thread.get("thread_id") or "")
        path = str(thread.get("path") or "").lstrip("/")
        line = thread.get("line")
        resolved = bool(thread.get("resolved"))

        for finding in updated:
            if finding.get("status") == "dismissed":
                continue
            if str(finding.get("file") or "").lstrip("/") != path:
                continue
            if line is not None and _finding_line(finding) != int(line):
                continue
            finding["githubThreadId"] = thread_id
            finding["githubCommentId"] = thread.get("comment_id")
            if resolved:
                if finding.get("status") != "resolved":
                    resolved_count += 1
                finding["status"] = "resolved"
            matched_threads.add(thread_id)
            break

    unmatched_threads = [
        str(thread.get("thread_id") or "")
        for thread in github_threads
        if str(thread.get("thread_id") or "") not in matched_threads
    ]
    summary = {
        "matched": len(matched_threads),
        "resolved": resolved_count,
        "unmatched_threads": unmatched_threads,
    }
    return updated, summary


async def reconcile_thread_with_github(
    thread_id: str,
    github_threads: list[dict[str, Any]],
) -> dict[str, Any]:
    findings = await load_findings(thread_id)
    updated, summary = reconcile_findings(findings, github_threads)
    await save_findings(thread_id, updated)
    return summary
