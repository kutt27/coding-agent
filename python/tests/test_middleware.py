from __future__ import annotations

import asyncio
import json
import time
import types
from typing import Any

import httpx
from langchain.agents.middleware import ModelRequest
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage

from agent.middleware import get_agent_middleware_stack, get_reviewer_middleware_stack
from agent.middleware.builtins import (
    build_model_call_limit_middleware,
    build_model_fallback_middleware,
    build_tool_error_middleware,
    build_tool_retry_middleware,
)
from agent.middleware.lifecycle import (
    CheckMessageQueueMiddleware,
    NotifyStepLimitMiddleware,
    PrepareAgentRunMiddleware,
    RefreshGithubProxyMiddleware,
    SlackAssistantStatusMiddleware,
    TimeoutWrapupMiddleware,
    notify_step_limit_reached,
)
from agent.middleware.model_sanitizers import (
    SanitizeFireworksMessagesMiddleware,
    SanitizeThinkingBlocksMiddleware,
    SubdirAgentsReadMiddleware,
    sanitize_fireworks_messages,
    sanitize_thinking_blocks,
)
from agent.middleware.tool_guards import (
    PlanModeMiddleware,
    PullRequestCreationGuardMiddleware,
    SanitizeToolInputsMiddleware,
    ToolArtifactMiddleware,
    WorkflowPushGuardMiddleware,
)
from agent.utils.deferred_model import DeferredErrorModel
from agent.utils.github_token import refresh_github_token_if_needed


def fake_runtime(configurable: dict[str, Any] | None = None):
    return types.SimpleNamespace(config={"configurable": configurable or {}})


def tool_request(name: str, args: dict[str, Any], configurable: dict[str, Any] | None = None):
    return types.SimpleNamespace(
        tool_call={"id": "call-1", "name": name, "args": args},
        tool=None,
        state={},
        runtime=fake_runtime(configurable),
    )


def model_request(messages, configurable=None, system_message=None):
    return ModelRequest(
        model=DeferredErrorModel(),
        messages=messages,
        system_message=system_message,
        runtime=fake_runtime(configurable),
        state={},
    )


def test_stack_order_and_composition():
    stack = get_agent_middleware_stack({"configurable": {"model": "claude-sonnet-4-5"}})
    assert len(stack) == 18

    names = [getattr(item, "name", item.__class__.__name__) for item in stack]
    custom_expected = [
        "prepare_agent_run",
        "sanitize_tool_inputs",
        "subdir_agents_read",
        "tool_artifact",
        "pr_creation_guard",
        "workflow_push_guard",
        "refresh_github_proxy",
        "check_message_queue",
        "slack_assistant_status",
        "timeout_wrapup",
        "notify_step_limit",
        "plan_mode",
        "sanitize_fireworks_messages",
        "sanitize_thinking_blocks",
    ]
    positions = [names.index(name) for name in custom_expected]
    assert positions == sorted(positions)

    reviewer_stack = get_reviewer_middleware_stack()
    assert len(reviewer_stack) == 7


def test_builtin_factories():
    mcl = build_model_call_limit_middleware({"max_model_calls": 5})
    assert mcl is not None
    assert build_tool_error_middleware() is not None
    assert build_tool_retry_middleware() is not None
    fallback = build_model_fallback_middleware(DeferredErrorModel(), {})
    assert fallback is not None


def test_prepare_agent_run_middleware():
    middleware = PrepareAgentRunMiddleware()
    assert middleware.before_agent({"messages": []}, fake_runtime()) == {
        "messages": [HumanMessage(content="Continue.")]
    }
    blank = HumanMessage(content="   ")
    assert middleware.before_agent({"messages": [blank]}, fake_runtime()) is not None
    assert (
        middleware.before_agent({"messages": [HumanMessage(content="hi")]}, fake_runtime())
        is None
    )


def test_sanitize_tool_inputs_middleware():
    middleware = SanitizeToolInputsMiddleware()
    captured: list[Any] = []
    request = tool_request("demo", {"text": "hello\x00world", "nested": ["a\x00b"]})

    def handler(req):
        captured.append(req.tool_call["args"])
        return ToolMessage(content="ok", tool_call_id="call-1", name="demo")

    middleware.wrap_tool_call(request, handler)
    assert captured[0] == {"text": "helloworld", "nested": ["ab"]}


def test_tool_artifact_middleware_truncates():
    middleware = ToolArtifactMiddleware(max_chars=100)
    request = tool_request("demo", {})
    result = middleware.wrap_tool_call(
        request,
        lambda req: ToolMessage(content="x" * 500, tool_call_id="call-1", name="demo"),
    )
    assert isinstance(result, ToolMessage)
    assert "truncated 400 chars" in result.content
    assert len(result.content) < 200


def test_pull_request_creation_guard():
    middleware = PullRequestCreationGuardMiddleware()
    called = []

    def handler(req):
        called.append(True)
        return ToolMessage(content="done", tool_call_id="call-1", name="open_pull_request")

    blocked = middleware.wrap_tool_call(
        tool_request("open_pull_request", {"title": "x"}, {"create_prs": False}),
        handler,
    )
    assert isinstance(blocked, ToolMessage)
    assert "disabled" in blocked.content
    assert not called

    allowed = middleware.wrap_tool_call(
        tool_request("open_pull_request", {"title": "x"}, {"create_prs": True}),
        handler,
    )
    assert allowed.content == "done"
    assert called == [True]


def test_workflow_push_guard():
    middleware = WorkflowPushGuardMiddleware()

    def handler(req):
        return ToolMessage(content="ran", tool_call_id="call-1", name="bash")

    blocked = middleware.wrap_tool_call(
        tool_request("bash", {"command": "git push origin main"}),
        handler,
    )
    assert isinstance(blocked, ToolMessage)
    assert "Blocked" in blocked.content

    blocked_bare = middleware.wrap_tool_call(tool_request("bash", {"command": "git push"}), handler)
    assert isinstance(blocked_bare, ToolMessage)

    allowed = middleware.wrap_tool_call(
        tool_request("bash", {"command": "git push origin feature/x"}),
        handler,
    )
    assert allowed.content == "ran"

    override = middleware.wrap_tool_call(
        tool_request(
            "bash",
            {"command": "git push origin main"},
            {"allow_protected_push": True},
        ),
        handler,
    )
    assert override.content == "ran"

    not_push = middleware.wrap_tool_call(tool_request("bash", {"command": "git status"}), handler)
    assert not_push.content == "ran"


def test_plan_mode_middleware():
    middleware = PlanModeMiddleware()

    def handler(req):
        return ToolMessage(content="ran", tool_call_id="call-1", name=req.tool_call["name"])

    blocked = middleware.wrap_tool_call(
        tool_request("read_repo_file", {"path": "a"}, {"plan_mode": True, "plan_status": "draft"}),
        handler,
    )
    assert isinstance(blocked, ToolMessage)
    assert "Plan mode is active" in blocked.content

    allowed = middleware.wrap_tool_call(
        tool_request("save_plan", {"plan": "x"}, {"plan_mode": True, "plan_status": "draft"}),
        handler,
    )
    assert allowed.content == "ran"

    approved = middleware.wrap_tool_call(
        tool_request("read_repo_file", {"path": "a"}, {"plan_mode": True, "plan_status": "approved"}),
        handler,
    )
    assert approved.content == "ran"


def test_subdir_agents_read_injects_instructions():
    middleware = SubdirAgentsReadMiddleware()
    request = model_request(
        [HumanMessage(content="hi")],
        {"agents_md": "Always run pytest."},
        system_message=SystemMessage(content="Base prompt"),
    )
    captured: list[Any] = []
    middleware.wrap_model_call(request, lambda req: captured.append(req) or "done")

    system = captured[0].system_message
    assert "Base prompt" in system.content
    assert "Always run pytest." in system.content

    again = middleware.wrap_model_call(captured[0], lambda req: captured.append(req) or "done")
    assert again == "done"
    assert captured[1].system_message.content.count("Always run pytest.") == 1


def test_sanitize_fireworks_messages_helper():
    messages = [
        HumanMessage(content="first"),
        HumanMessage(content="second"),
        AIMessage(content="   "),
        AIMessage(content="answer"),
    ]
    cleaned = sanitize_fireworks_messages(messages)
    assert len(cleaned) == 2
    assert "first" in cleaned[0].content and "second" in cleaned[0].content
    assert cleaned[1].content == "answer"

    middleware = SanitizeFireworksMessagesMiddleware()
    request = model_request(messages)
    captured: list[Any] = []
    middleware.wrap_model_call(request, lambda req: captured.append(req) or "ok")
    assert len(captured[0].messages) == 2


def test_sanitize_thinking_blocks_helper():
    message = AIMessage(
        content=[
            {"type": "thinking", "thinking": "secret reasoning"},
            {"type": "text", "text": "hello"},
            {"type": "redacted_thinking", "data": "xxx"},
        ]
    )
    cleaned = sanitize_thinking_blocks([message])
    assert cleaned[0].content == [{"type": "text", "text": "hello"}]

    middleware = SanitizeThinkingBlocksMiddleware()
    captured: list[Any] = []
    middleware.wrap_model_call(model_request([message]), lambda req: captured.append(req) or "ok")
    assert captured[0].messages[0].content == [{"type": "text", "text": "hello"}]


def test_message_queue_and_timeout_middleware():
    configurable: dict[str, Any] = {"message_queue": ["queued one", "queued two"]}
    runtime = fake_runtime(configurable)
    middleware = CheckMessageQueueMiddleware()
    first = middleware.before_model({}, runtime)
    assert first == {"messages": [HumanMessage(content="queued one")]}
    assert configurable["message_queue"] == ["queued two"]
    second = middleware.before_model({}, runtime)
    assert second == {"messages": [HumanMessage(content="queued two")]}
    assert middleware.before_model({}, runtime) is None

    timeout = TimeoutWrapupMiddleware(timeout_seconds=100, warn_seconds=30)
    fresh = fake_runtime({"run_started_at": time.time()})
    assert timeout.before_model({}, fresh) is None
    assert "wrapup_requested" not in fresh.config["configurable"]

    expired_config = {"run_started_at": time.time() - 80}
    expired = fake_runtime(expired_config)
    result = timeout.before_model({}, expired)
    assert result is not None
    assert "time limit" in result["messages"][0].content.lower()
    assert expired_config["wrapup_requested"] is True
    assert timeout.before_model({}, expired) is None


def test_step_limit_notification():
    configurable = {"max_steps": 3, "step_count": 0}
    runtime = fake_runtime(configurable)

    assert notify_step_limit_reached({}, runtime) is None
    assert notify_step_limit_reached({}, runtime) is None
    notified = notify_step_limit_reached({}, runtime)
    assert notified is not None
    assert "Step limit (3)" in notified["messages"][0].content
    assert configurable["step_count"] == 3
    assert notify_step_limit_reached({}, runtime) is None

    middleware = NotifyStepLimitMiddleware()
    assert middleware.before_model({}, fake_runtime({})) is None


def test_slack_status_and_github_refresh_middleware(monkeypatch):
    from agent.middleware import lifecycle as lifecycle_module

    slack_calls: list[tuple[str, str, str]] = []

    async def fake_status(channel_id: str, thread_ts: str, status: str) -> bool:
        slack_calls.append((channel_id, thread_ts, status))
        return True

    monkeypatch.setattr(lifecycle_module, "set_slack_assistant_status", fake_status)

    middleware = SlackAssistantStatusMiddleware(status="working on it")
    runtime = fake_runtime({"slack_thread": {"channel_id": "C1", "thread_ts": "1.2"}})
    asyncio.run(middleware.abefore_agent({}, runtime))
    assert slack_calls == [("C1", "1.2", "working on it")]

    asyncio.run(middleware.abefore_agent({}, fake_runtime({})))
    assert len(slack_calls) == 1

    refresh_calls: list[dict[str, Any]] = []

    async def fake_refresh(configurable: dict[str, Any]) -> str:
        refresh_calls.append(configurable)
        return "new-token"

    monkeypatch.setattr(lifecycle_module, "refresh_github_token_if_needed", fake_refresh)
    configurable = {"github_refresh_token": "r"}
    asyncio.run(RefreshGithubProxyMiddleware().abefore_model({}, fake_runtime(configurable)))
    assert refresh_calls == [configurable]


def test_refresh_github_token_helper(monkeypatch):
    monkeypatch.setenv("GITHUB_APP_CLIENT_ID", "cid")
    monkeypatch.setenv("GITHUB_APP_CLIENT_SECRET", "secret")

    calls: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content))
        return httpx.Response(
            200,
            json={"access_token": "fresh", "refresh_token": "fresh-refresh", "expires_in": 3600},
        )

    configurable = {
        "github_token": "expired",
        "github_refresh_token": "old-refresh",
        "github_token_expires_at": time.time() - 10,
    }
    token = asyncio.run(
        refresh_github_token_if_needed(
            configurable,
            transport=httpx.MockTransport(handler),
        )
    )
    assert token == "fresh"
    assert configurable["github_token"] == "fresh"
    assert configurable["github_refresh_token"] == "fresh-refresh"
    assert configurable["github_token_expires_at"] > time.time()
    assert calls[0]["grant_type"] == "refresh_token"

    # Fresh token -> no refresh call.
    calls.clear()
    still_valid = {"github_token": "ok", "github_refresh_token": "r", "github_token_expires_at": time.time() + 3600}
    assert asyncio.run(refresh_github_token_if_needed(still_valid, transport=httpx.MockTransport(handler))) == "ok"
    assert calls == []
