from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

HUNK_RE = re.compile(r"^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@")


@dataclass
class FileDiff:
    path: str
    old_path: str | None = None
    new_lines: set[int] = field(default_factory=set)
    old_lines: set[int] = field(default_factory=set)
    added: int = 0
    removed: int = 0


def _normalize_path(raw: str) -> str | None:
    path = raw.strip().split("\t")[0]
    if path == "/dev/null":
        return None
    if path.startswith("a/") or path.startswith("b/"):
        return path[2:]
    return path


def parse_diff(diff_text: str) -> dict[str, FileDiff]:
    files: dict[str, FileDiff] = {}
    current: FileDiff | None = None
    pending_old_path: str | None = None
    old_no = 0
    new_no = 0

    for line in diff_text.splitlines():
        if line.startswith("diff --git "):
            current = None
            pending_old_path = None
            old_no = new_no = 0
            continue

        if line.startswith("--- "):
            pending_old_path = _normalize_path(line[4:])
            continue

        if line.startswith("+++ "):
            new_path = _normalize_path(line[4:])
            if new_path is not None:
                current = files.setdefault(new_path, FileDiff(path=new_path))
                if pending_old_path is not None:
                    current.old_path = pending_old_path
            pending_old_path = None
            continue

        match = HUNK_RE.match(line)
        if match:
            old_no = int(match.group(1))
            new_no = int(match.group(2))
            continue

        if current is None:
            continue

        if line.startswith("+"):
            current.new_lines.add(new_no)
            current.added += 1
            new_no += 1
        elif line.startswith("-"):
            current.old_lines.add(old_no)
            current.removed += 1
            old_no += 1
        elif line.startswith(" "):
            current.new_lines.add(new_no)
            current.old_lines.add(old_no)
            new_no += 1
            old_no += 1
        elif line.startswith("\\"):
            continue

    return files


def _finding_line(finding: dict[str, Any]) -> int | None:
    line = finding.get("startLine")
    if line is None:
        line = finding.get("endLine")
    return int(line) if line is not None else None


def is_line_in_diff(files: dict[str, FileDiff], finding: dict[str, Any]) -> bool:
    path = str(finding.get("file") or "").lstrip("/")
    file_diff = files.get(path)
    if file_diff is None:
        return False
    line = _finding_line(finding)
    if line is None:
        return False
    side = str(finding.get("side") or "RIGHT").upper()
    if side == "LEFT":
        return line in file_diff.old_lines
    return line in file_diff.new_lines


def validate_finding_lines(
    findings: list[dict[str, Any]],
    diff_text: str,
) -> list[dict[str, Any]]:
    """Validate findings against a diff and flag in-diff status.

    Returns the findings with `inDiff` updated; findings without a file/line are
    left untouched and treated as out-of-diff summary notes.
    """
    files = parse_diff(diff_text)
    validated: list[dict[str, Any]] = []
    for finding in findings:
        updated = dict(finding)
        if updated.get("file") and _finding_line(updated) is not None:
            updated["inDiff"] = is_line_in_diff(files, updated)
        validated.append(updated)
    return validated
