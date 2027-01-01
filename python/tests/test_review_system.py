from __future__ import annotations

import asyncio
import json
from typing import Any

import httpx
import pytest

from agent.review import (
    build_review_payload,
    extract_trace_context,
    group_findings_by_file,
    parse_diff,
    reconcile_findings,
    validate_finding_lines,
)
from agent.review.findings import (
    add_finding_to_thread,
    load_findings,
    make_finding,
    update_finding_status,
)
from agent.review.publish import mark_review_published, publish_review_to_github

DIFF = """diff --git a/src/app.py b/src/app.py
index 1111111..2222222 100644
--- a/src/app.py
+++ b/src/app.py
@@ -10,3 +10,4 @@ def main():
     x = 1
-    y = 2
+    y = 3
+    z = 4
     return x
@@ -30,2 +31,2 @@
     a = 1
-    b = 2
+    b = 3
diff --git a/new.txt b/new.txt
new file mode 100644
--- /dev/null
+++ b/new.txt
@@ -0,0 +1,2 @@
+hello
+world
"""


def test_parse_diff_tracks_lines_and_counts():
    files = parse_diff(DIFF)
    assert set(files) == {"src/app.py", "new.txt"}

    app = files["src/app.py"]
    assert app.old_path == "src/app.py"
    assert app.new_lines == {10, 11, 12, 13, 31, 32}
    assert app.old_lines == {10, 11, 12, 30, 31}
    assert app.added == 3
    assert app.removed == 2

    new_file = files["new.txt"]
    assert new_file.old_path is None
    assert new_file.new_lines == {1, 2}
    assert new_file.added == 2


def test_validate_finding_lines_sets_in_diff():
    findings = [
        {"file": "src/app.py", "startLine": 11, "side": "RIGHT", "inDiff": False},
        {"file": "src/app.py", "startLine": 99, "side": "RIGHT", "inDiff": True},
        {"file": "src/app.py", "startLine": 11, "side": "LEFT", "inDiff": False},
        {"file": "src/app.py", "startLine": 13, "side": "LEFT", "inDiff": True},
        {"file": "new.txt", "startLine": 2, "side": "RIGHT", "inDiff": False},
        {"file": "src/other.py", "startLine": 5, "side": "RIGHT", "inDiff": True},
        {"file": "src/app.py", "startLine": None, "endLine": None, "inDiff": True},
    ]
    validated = validate_finding_lines(findings, DIFF)
    assert [f["inDiff"] for f in validated] == [True, False, True, False, True, False, True]
    # Original objects are not mutated.
    assert findings[0]["inDiff"] is False


def test_group_findings_by_file_sorts_deterministically():
    findings = [
        {"file": "b.py", "startLine": 5, "severity": "low", "title": "b5"},
        {"file": "a.py", "startLine": 20, "severity": "low", "title": "a20"},
        {"file": "a.py", "startLine": 5, "severity": "medium", "title": "a5-med"},
        {"file": "a.py", "startLine": 5, "severity": "critical", "title": "a5-crit"},
    ]
    grouped = group_findings_by_file(findings)
    assert [group["file"] for group in grouped] == ["a.py", "b.py"]
    assert [f["title"] for f in grouped[0]["findings"]] == ["a5-crit", "a5-med", "a20"]
    assert [f["title"] for f in grouped[1]["findings"]] == ["b5"]


def test_build_review_payload_filters_and_formats():
    findings = [
        {
            "severity": "high",
            "title": "Null deref",
            "description": "May be null",
            "suggestion": "Guard it",
            "file": "/src/app.py",
            "startLine": 11,
            "side": "RIGHT",
            "status": "open",
            "inDiff": True,
        },
        {
            "severity": "low",
            "title": "Resolved one",
            "description": "x",
            "file": "src/app.py",
            "startLine": 12,
            "status": "resolved",
            "inDiff": True,
        },
        {
            "severity": "low",
            "title": "No line",
            "description": "x",
            "file": "src/app.py",
            "startLine": None,
            "status": "open",
            "inDiff": True,
        },
        {
            "severity": "low",
            "title": "Out of diff",
            "description": "x",
            "file": "src/app.py",
            "startLine": 99,
            "status": "open",
            "inDiff": False,
        },
    ]
    payload = build_review_payload(findings, summary="Summary text")
    assert payload["body"] == "Summary text"
    assert payload["event"] == "COMMENT"
    assert len(payload["comments"]) == 1
    comment = payload["comments"][0]
    assert comment["path"] == "src/app.py"
    assert comment["line"] == 11
    assert comment["side"] == "RIGHT"
    assert comment["body"].startswith("**[HIGH] Null deref**")
    assert "Suggestion: Guard it" in comment["body"]


def test_publish_review_to_github_and_mark_published(monkeypatch):
    captured: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(
            {
                "url": str(request.url),
                "auth": request.headers.get("authorization"),
                "body": json.loads(request.content),
            }
        )
        return httpx.Response(200, json={"id": 555})

    findings = [
        {
            "severity": "medium",
            "title": "Rename",
            "description": "Unclear name",
            "file": "src/app.py",
            "startLine": 12,
            "side": "RIGHT",
            "status": "open",
            "inDiff": True,
        }
    ]
    result = asyncio.run(
        publish_review_to_github(
            owner="acme",
            repo="widgets",
            pr_number=12,
            findings=findings,
            summary="Review summary",
            token="ghp_test",
            transport=httpx.MockTransport(handler),
        )
    )
    assert result == {"ok": True, "status": 200, "review_id": 555, "comments": 1}
    assert captured[0]["url"] == "https://api.github.com/repos/acme/widgets/pulls/12/reviews"
    assert captured[0]["auth"] == "Bearer ghp_test"
    assert captured[0]["body"]["comments"][0]["line"] == 12

    def error_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(422, text="Unprocessable")

    failed = asyncio.run(
        publish_review_to_github(
            owner="acme",
            repo="widgets",
            pr_number=12,
            findings=findings,
            summary="Review summary",
            token="ghp_test",
            transport=httpx.MockTransport(error_handler),
        )
    )
    assert failed["ok"] is False
    assert failed["status"] == 422

    from agent.review import publish as publish_module

    store: dict[str, dict[str, Any]] = {"t1": {}}

    async def get_metadata(thread_id: str):
        return dict(store[thread_id])

    async def update_metadata(thread_id: str, metadata: dict[str, Any]):
        store[thread_id] = dict(metadata)

    monkeypatch.setattr(publish_module.lg, "get_thread_metadata", get_metadata)
    monkeypatch.setattr(publish_module.lg, "update_thread_metadata", update_metadata)
    asyncio.run(mark_review_published("t1", 555))
    assert store["t1"]["review_status"] == "completed"
    assert store["t1"]["review_id"] == 555


def test_reconcile_findings_with_github_threads():
    findings = [
        {
            "id": "f1",
            "file": "src/app.py",
            "startLine": 11,
            "endLine": None,
            "status": "open",
        },
        {
            "id": "f2",
            "file": "src/app.py",
            "startLine": 12,
            "status": "open",
        },
        {
            "id": "f3",
            "file": "src/app.py",
            "startLine": 13,
            "status": "dismissed",
        },
    ]
    github_threads = [
        {"thread_id": "PRT_1", "comment_id": 101, "path": "src/app.py", "line": 11, "resolved": True},
        {"thread_id": "PRT_2", "comment_id": 102, "path": "src/app.py", "line": 13, "resolved": True},
        {"thread_id": "PRT_3", "comment_id": 103, "path": "other.py", "line": 5, "resolved": False},
    ]

    updated, summary = reconcile_findings(findings, github_threads)
    assert updated[0]["status"] == "resolved"
    assert updated[0]["githubThreadId"] == "PRT_1"
    assert updated[0]["githubCommentId"] == 101
    assert updated[1]["status"] == "open"
    assert updated[1].get("githubThreadId") is None
    assert updated[2]["status"] == "dismissed"
    assert summary == {"matched": 1, "resolved": 1, "unmatched_threads": ["PRT_2", "PRT_3"]}


def test_findings_persistence(monkeypatch):
    from agent.review import findings as findings_module

    store: dict[str, dict[str, Any]] = {"t1": {}}

    async def get_metadata(thread_id: str):
        return dict(store[thread_id])

    async def update_metadata(thread_id: str, metadata: dict[str, Any]):
        store[thread_id] = dict(metadata)

    monkeypatch.setattr(findings_module.lg, "get_thread_metadata", get_metadata)
    monkeypatch.setattr(findings_module.lg, "update_thread_metadata", update_metadata)

    finding = make_finding(
        severity="high",
        confidence="high",
        category="bug",
        title="Bug",
        description="Desc",
        file="src/app.py",
        start_line=5,
    )
    asyncio.run(add_finding_to_thread("t1", finding))
    loaded = asyncio.run(load_findings("t1"))
    assert len(loaded) == 1
    assert loaded[0]["id"] == finding["id"]

    updated = asyncio.run(update_finding_status("t1", finding["id"], "resolved"))
    assert updated is not None and updated["status"] == "resolved"

    assert asyncio.run(update_finding_status("t1", "missing", "resolved")) is None
    with pytest.raises(ValueError, match="Invalid finding status"):
        asyncio.run(update_finding_status("t1", finding["id"], "bogus"))


def test_extract_trace_context():
    context = extract_trace_context(
        {
            "thread_id": "t1",
            "run_id": "r1",
            "trace_url": "https://smith.example.com/trace/1",
            "pr_generation_trace_id": "gen-1",
        }
    )
    assert context == {
        "thread_id": "t1",
        "run_id": "r1",
        "trace_url": "https://smith.example.com/trace/1",
        "pr_generation_trace_id": "gen-1",
    }
    assert extract_trace_context(None) == {
        "thread_id": None,
        "run_id": None,
        "trace_url": None,
        "pr_generation_trace_id": None,
    }
