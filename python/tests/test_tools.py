from __future__ import annotations

import asyncio
import json
import types
from typing import Any

import httpx
import pytest

from agent.tools import get_tools
from agent.utils.url_safety import UnsafeUrlError, validate_url


def fake_runtime(configurable: dict[str, Any] | None = None):
    return types.SimpleNamespace(config={"configurable": configurable or {}})


async def call_tool(tool_obj, **kwargs):
    import inspect

    if tool_obj.coroutine is not None:
        result = tool_obj.coroutine(**kwargs)
    else:
        result = tool_obj.func(**kwargs)
    if inspect.isawaitable(result):
        result = await result
    return result


def mock_transport(handler) -> httpx.MockTransport:
    return httpx.MockTransport(handler)


def test_tool_registration_per_surface():
    agent_tools = get_tools(surface="agent")
    reviewer_tools = get_tools(surface="reviewer")
    chat_tools = get_tools(surface="chat")
    analyzer_tools = get_tools(surface="analyzer")
    scheduler_tools = get_tools(surface="scheduler")

    assert len(agent_tools) >= 20
    assert len(reviewer_tools) >= 4
    assert len(chat_tools) == 3
    assert len(analyzer_tools) == 4
    assert len(scheduler_tools) >= 10

    agent_names = {tool.name for tool in agent_tools}
    assert len(agent_names) == len(agent_tools)
    for expected in (
        "fetch_url",
        "http_request",
        "web_search",
        "read_repo_file",
        "open_pull_request",
        "slack_thread_reply",
        "linear_comment",
        "add_finding",
        "publish_review",
        "enter_plan_mode",
        "save_plan",
        "schedule_thread_wakeup",
    ):
        assert expected in agent_names

    assert {tool.name for tool in chat_tools} == {
        "read_repo_file",
        "search_repo_code",
        "list_findings",
    }
    for tool_obj in agent_tools:
        assert tool_obj.description


def test_url_safety_blocks_unsafe_targets():
    with pytest.raises(UnsafeUrlError):
        validate_url("file:///etc/passwd")
    with pytest.raises(UnsafeUrlError):
        validate_url("http://localhost:3000/admin")
    with pytest.raises(UnsafeUrlError):
        validate_url("http://127.0.0.1/")
    with pytest.raises(UnsafeUrlError):
        validate_url("http://10.0.0.5/")
    with pytest.raises(UnsafeUrlError):
        validate_url("http://169.254.169.254/latest/meta-data")
    with pytest.raises(UnsafeUrlError):
        validate_url("https://internal.example.com/", resolver=lambda host, port: ["192.168.1.5"])


def test_url_safety_allows_public_targets():
    assert validate_url(
        "https://example.com/docs",
        resolver=lambda host, port: ["93.184.216.34"],
    ) == "https://example.com/docs"
    assert validate_url("https://8.8.8.8/") == "https://8.8.8.8/"


def test_fetch_url_and_http_request(monkeypatch):
    from agent.tools import web

    monkeypatch.setattr(web, "validate_url", lambda url: url)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/page":
            return httpx.Response(
                200,
                headers={"content-type": "text/html"},
                text="<h1>Title</h1><p>Hello world</p>",
            )
        return httpx.Response(
            201,
            headers={"content-type": "application/json"},
            json={"status": "created"},
        )

    monkeypatch.setattr(
        web,
        "_client",
        lambda: httpx.AsyncClient(transport=mock_transport(handler)),
    )

    fetched = asyncio.run(call_tool(web.fetch_url, url="https://example.com/page"))
    assert "# Title" in fetched
    assert "Hello world" in fetched
    assert "<h1>" not in fetched

    result = json.loads(
        asyncio.run(
            call_tool(
                web.http_request,
                method="post",
                url="https://example.com/api",
                headers={"Content-Type": "application/json"},
                body='{"a":1}',
            )
        )
    )
    assert result["status"] == 201
    assert '"created"' in result["body"]


def test_fetch_url_reports_unsafe_url():
    from agent.tools import web

    result = json.loads(asyncio.run(call_tool(web.fetch_url, url="http://localhost:2024")))
    assert "error" in result


def test_web_search_requires_exa_key(monkeypatch):
    from agent.tools import web

    monkeypatch.delenv("EXA_API_KEY", raising=False)
    result = json.loads(asyncio.run(call_tool(web.web_search, query="python")))
    assert "EXA_API_KEY" in result["error"]


def test_github_file_and_pr_tools(monkeypatch):
    from agent.tools import github

    monkeypatch.setenv("GITHUB_TOKEN", "ghp_test")
    calls: list[tuple[str, str, dict]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content) if request.content else None
        calls.append((request.method, str(request.url), payload or {}))
        if "/contents/" in request.url.path:
            import base64

            return httpx.Response(
                200,
                json={
                    "path": "src/app.py",
                    "sha": "abc",
                    "content": base64.b64encode(b"print('hi')\n").decode(),
                },
            )
        if request.url.path.endswith("/pulls"):
            return httpx.Response(
                201,
                json={"number": 7, "html_url": "https://github.com/acme/widgets/pull/7"},
            )
        if request.url.path.startswith("/search/code"):
            return httpx.Response(
                200,
                json={"items": [{"path": "src/app.py", "html_url": "https://github.com/x"}]},
            )
        if request.url.path.endswith("/requested_reviewers"):
            return httpx.Response(201, json={})
        if request.url.path.endswith("/replies"):
            return httpx.Response(201, json={"id": 99, "html_url": "https://github.com/c/99"})
        if request.url.path == "/graphql":
            return httpx.Response(
                200,
                json={"data": {"resolveReviewThread": {"thread": {"id": "t", "isResolved": True}}}},
            )
        if request.url.path.endswith("/issues"):
            return httpx.Response(
                201, json={"number": 3, "html_url": "https://github.com/langchain-ai/open-swe/issues/3"}
            )
        return httpx.Response(404, json={})

    monkeypatch.setattr(
        github, "_client", lambda: httpx.AsyncClient(transport=mock_transport(handler))
    )
    runtime = fake_runtime({"repo": {"owner": "acme", "name": "widgets"}})

    content = json.loads(
        asyncio.run(call_tool(github.read_repo_file, path="src/app.py", runtime=runtime))
    )
    assert content["content"] == "print('hi')\n"
    assert content["sha"] == "abc"

    search = json.loads(
        asyncio.run(call_tool(github.search_repo_code, query="print", runtime=runtime))
    )
    assert search["results"][0]["path"] == "src/app.py"

    pr = json.loads(
        asyncio.run(
            call_tool(
                github.open_pull_request,
                title="Fix",
                head="fix/bug",
                base="main",
                body="Details",
                runtime=runtime,
            )
        )
    )
    assert pr == {"number": 7, "url": "https://github.com/acme/widgets/pull/7"}
    pr_call = next(c for c in calls if c[0] == "POST" and c[1].endswith("/pulls"))
    assert pr_call[2] == {"title": "Fix", "head": "fix/bug", "base": "main", "body": "Details"}

    review_req = json.loads(
        asyncio.run(
            call_tool(
                github.request_pr_review, pull_number=7, reviewers=["bob"], runtime=runtime
            )
        )
    )
    assert review_req == {"ok": True, "status": 201}

    reply = json.loads(
        asyncio.run(
            call_tool(
                github.reply_to_finding_thread,
                pull_number=7,
                comment_id=10,
                body="Fixed",
                runtime=runtime,
            )
        )
    )
    assert reply["id"] == 99

    resolved = json.loads(
        asyncio.run(call_tool(github.resolve_finding_thread, thread_id="PRT_1", runtime=runtime))
    )
    assert resolved == {"ok": True, "resolved": True}

    issue = json.loads(
        asyncio.run(
            call_tool(github.report_platform_issue, title="Bug", body="Desc", runtime=runtime)
        )
    )
    assert issue["number"] == 3


def test_github_tools_without_token(monkeypatch):
    from agent.tools import github

    for var in (
        "GITHUB_TOKEN",
        "GITHUB_APP_ID",
        "GITHUB_APP_PRIVATE_KEY",
        "GITHUB_APP_INSTALLATION_ID",
    ):
        monkeypatch.delenv(var, raising=False)

    runtime = fake_runtime({})
    result = json.loads(
        asyncio.run(call_tool(github.read_repo_file, path="a.txt", owner="o", repo="r", runtime=runtime))
    )
    assert "No GitHub token" in result["error"]


def test_slack_and_linear_tools(monkeypatch):
    from agent.tools import linear, slack

    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-test")
    monkeypatch.setenv("LINEAR_API_KEY", "lin_api_test")

    slack_calls: list[tuple[str, dict]] = []

    def slack_handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content)
        slack_calls.append((request.url.path, payload))
        if request.url.path.endswith("conversations.replies"):
            return httpx.Response(
                200,
                json={"ok": True, "messages": [{"user": "U1", "text": "hi", "ts": "1.2"}]},
            )
        if request.url.path.endswith("chat.postMessage"):
            return httpx.Response(200, json={"ok": True, "ts": "9.9"})
        return httpx.Response(200, json={"ok": True})

    monkeypatch.setattr(
        slack, "_client", lambda: httpx.AsyncClient(transport=mock_transport(slack_handler))
    )

    replied = json.loads(
        asyncio.run(call_tool(slack.slack_thread_reply, channel="C1", thread_ts="1.2", text="yo"))
    )
    assert replied == {"ok": True, "ts": "9.9"}
    assert slack_calls[-1][0].endswith("chat.postMessage")

    messages = json.loads(
        asyncio.run(call_tool(slack.slack_read_thread_messages, channel="C1", thread_ts="1.2"))
    )
    assert messages["messages"][0]["text"] == "hi"

    reacted = json.loads(
        asyncio.run(
            call_tool(slack.slack_add_reaction, channel="C1", timestamp="1.2", name="white_check_mark")
        )
    )
    assert reacted == {"ok": True}

    started = json.loads(asyncio.run(call_tool(slack.slack_start_new_thread, channel="C1", text="new")))
    assert started["ok"] is True

    def linear_handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        query = body["query"]
        if "commentCreate" in query:
            return httpx.Response(
                200, json={"data": {"commentCreate": {"success": True, "comment": {"id": "c1"}}}}
            )
        return httpx.Response(
            200,
            json={
                "data": {
                    "issueCreate": {
                        "success": True,
                        "issue": {"id": "i1", "identifier": "ENG-1", "url": "https://linear.app/i1"},
                    }
                }
            },
        )

    monkeypatch.setattr(
        linear, "_client", lambda: httpx.AsyncClient(transport=mock_transport(linear_handler))
    )

    comment = json.loads(
        asyncio.run(call_tool(linear.linear_comment, issue_id="issue-1", body="hello"))
    )
    assert comment == {"ok": True, "comment_id": "c1"}

    created = json.loads(
        asyncio.run(
            call_tool(linear.linear_create_issue, team_id="team-1", title="Task", description="Desc")
        )
    )
    assert created["identifier"] == "ENG-1"


def test_review_finding_tools_and_publish(monkeypatch):
    from agent.tools import review

    store: dict[str, dict[str, Any]] = {"thread-1": {"repo_full_name": "acme/widgets"}}

    async def get_metadata(thread_id: str):
        return dict(store.get(thread_id, {}))

    async def update_metadata(thread_id: str, metadata: dict[str, Any]):
        store[thread_id] = dict(metadata)

    monkeypatch.setattr(review.lg, "get_thread_metadata", get_metadata)
    monkeypatch.setattr(review.lg, "update_thread_metadata", update_metadata)
    monkeypatch.setenv("GITHUB_TOKEN", "ghp_test")

    review_calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        review_calls.append(json.loads(request.content))
        return httpx.Response(200, json={"id": 1})

    monkeypatch.setattr(
        review, "_client", lambda: httpx.AsyncClient(transport=mock_transport(handler))
    )

    runtime = fake_runtime(
        {"thread_id": "thread-1", "repo": {"owner": "acme", "name": "widgets"}, "pr_number": 12}
    )

    added = json.loads(
        asyncio.run(
            call_tool(
                review.add_finding,
                severity="high",
                confidence="high",
                category="bug",
                title="Null deref",
                description="Object may be null",
                file="src/app.py",
                start_line=10,
                suggestion="Guard the access",
                runtime=runtime,
            )
        )
    )
    assert added["status"] == "open"
    assert added["startLine"] == 10

    listed = json.loads(asyncio.run(call_tool(review.list_findings, runtime=runtime)))
    assert len(listed["findings"]) == 1

    updated = json.loads(
        asyncio.run(
            call_tool(review.update_finding, finding_id=added["id"], status="resolved", runtime=runtime)
        )
    )
    assert updated["status"] == "resolved"

    second = json.loads(
        asyncio.run(
            call_tool(
                review.add_finding,
                severity="medium",
                confidence="medium",
                category="style",
                title="Naming",
                description="Rename variable",
                file="src/app.py",
                start_line=20,
                runtime=runtime,
            )
        )
    )
    assert second["id"] != added["id"]

    published = json.loads(asyncio.run(call_tool(review.publish_review, runtime=runtime)))
    assert published["ok"] is True
    assert published["comments"] == 1
    posted = review_calls[0]
    assert posted["event"] == "COMMENT"
    assert posted["comments"][0]["path"] == "src/app.py"
    assert posted["comments"][0]["line"] == 20
    assert store["thread-1"]["review_status"] == "completed"


def test_plan_and_lifecycle_tools(monkeypatch):
    from agent.tools import lifecycle, plan

    store: dict[str, dict[str, Any]] = {"thread-1": {}}

    async def get_metadata(thread_id: str):
        return dict(store.get(thread_id, {}))

    async def update_metadata(thread_id: str, metadata: dict[str, Any]):
        store[thread_id] = dict(metadata)

    monkeypatch.setattr(plan.lg, "get_thread_metadata", get_metadata)
    monkeypatch.setattr(plan.lg, "update_thread_metadata", update_metadata)

    runtime = fake_runtime({"thread_id": "thread-1"})

    entered = json.loads(asyncio.run(call_tool(plan.enter_plan_mode, runtime=runtime)))
    assert entered == {"plan_mode": True, "plan_status": "draft"}
    assert store["thread-1"]["plan_mode"] is True

    saved = json.loads(asyncio.run(call_tool(plan.save_plan, plan="1. Do this", runtime=runtime)))
    assert saved["plan_status"] == "pending_approval"
    assert store["thread-1"]["plan"] == "1. Do this"
    assert store["thread-1"]["plan_status"] == "pending_approval"

    created_runs: list[dict[str, Any]] = []

    class FakeRuns:
        async def create(self, thread_id, assistant_id, **kwargs):
            created_runs.append({"thread_id": thread_id, "assistant_id": assistant_id, **kwargs})
            return {"run_id": "run-1"}

    class FakeClient:
        runs = FakeRuns()

    monkeypatch.setattr(lifecycle.lg, "get_langgraph_client", lambda: FakeClient())

    scheduled = json.loads(
        asyncio.run(
            call_tool(
                lifecycle.schedule_thread_wakeup,
                delay_seconds=600,
                prompt="check the build",
                runtime=runtime,
            )
        )
    )
    assert scheduled == {"scheduled": True, "delay_seconds": 600, "run_id": "run-1"}
    assert created_runs[0]["thread_id"] == "thread-1"
    assert created_runs[0]["after_seconds"] == 600
    assert created_runs[0]["multitask_strategy"] == "enqueue"
