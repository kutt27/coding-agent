from __future__ import annotations

from typing import Any

SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3}


def _severity_rank(finding: dict[str, Any]) -> int:
    return SEVERITY_ORDER.get(str(finding.get("severity", "")).lower(), 99)


def _line_rank(finding: dict[str, Any]) -> int:
    line = finding.get("startLine")
    if line is None:
        line = finding.get("endLine")
    return int(line) if line is not None else 10**6


def sort_findings(findings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(
        findings,
        key=lambda finding: (
            str(finding.get("file") or ""),
            _line_rank(finding),
            _severity_rank(finding),
        ),
    )


def group_findings_by_file(findings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    groups: dict[str, list[dict[str, Any]]] = {}
    for finding in findings:
        file_key = str(finding.get("file") or "(no file)")
        groups.setdefault(file_key, []).append(finding)

    result: list[dict[str, Any]] = []
    for file_path in sorted(groups):
        grouped = sorted(groups[file_path], key=lambda f: (_line_rank(f), _severity_rank(f)))
        result.append({"file": file_path, "findings": grouped})
    return result
