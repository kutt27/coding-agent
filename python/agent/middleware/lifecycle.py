from __future__ import annotations

import os
import time
from typing import Any

import httpx
from langchain.agents.middleware import AgentMiddleware
from langchain_core.messages import HumanMessage

from agent.middleware._utils import configurable_from_runtime
from agent.utils.github_token import refresh_github_token_if_needed


class PrepareAgentRunMiddleware(AgentMiddleware):
    name = "prepare_agent_run"

    def before_agent(self, state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
        messages = list(state.get("messages") or [])
        if not messages:
            return {"messages": [HumanMessage(content="Continue.")]}
        last = messages[-1]
        if getattr(last, "type", None) == "human":
            content = getattr(last, "content", None)
            if isinstance(content, str) and not content.strip():
                return {"messages": [HumanMessage(content="Continue.")]}
        return None

    async def abefore_agent(self, state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
        return self.before_agent(state, runtime)


class RefreshGithubProxyMiddleware(AgentMiddleware):
    name = "refresh_github_proxy"

    async def abefore_model(self, state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
        configurable = configurable_from_runtime(runtime)
        if not configurable:
            return None
        try:
            await refresh_github_token_if_needed(configurable)
        except Exception:
            return None
        return None

    def before_model(self, state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
        return None


class CheckMessageQueueMiddleware(AgentMiddleware):
    name = "check_message_queue"

    def before_model(self, state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
        configurable = configurable_from_runtime(runtime)
        queue = configurable.get("message_queue")
        if isinstance(queue, list) and queue:
            message = queue.pop(0)
            return {"messages": [HumanMessage(content=str(message))]}
        return None

    async def abefore_model(self, state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
        return self.before_model(state, runtime)


async def set_slack_assistant_status(channel_id: str, thread_ts: str, status: str) -> bool:
    token = os.environ.get("SLACK_BOT_TOKEN")
    if not token:
        return False
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.post(
            "https://slack.com/api/assistants.threads.setStatus",
            headers={"Authorization": f"Bearer {token}"},
            json={"channel_id": channel_id, "thread_ts": thread_ts, "status": status},
        )
    return bool(response.json().get("ok"))


class SlackAssistantStatusMiddleware(AgentMiddleware):
    name = "slack_assistant_status"

    def __init__(self, status: str = "is working..."):
        self.status = status

    def before_agent(self, state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
        return None

    async def abefore_agent(self, state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
        configurable = configurable_from_runtime(runtime)
        slack_thread = configurable.get("slack_thread")
        if not isinstance(slack_thread, dict):
            return None
        channel_id = slack_thread.get("channel_id")
        thread_ts = slack_thread.get("thread_ts")
        if not channel_id or not thread_ts:
            return None
        try:
            await set_slack_assistant_status(str(channel_id), str(thread_ts), self.status)
        except Exception:
            return None
        return None


class TimeoutWrapupMiddleware(AgentMiddleware):
    name = "timeout_wrapup"

    def __init__(self, timeout_seconds: int = 1800, warn_seconds: int = 300):
        self.timeout_seconds = timeout_seconds
        self.warn_seconds = warn_seconds

    def before_model(self, state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
        configurable = configurable_from_runtime(runtime)
        started_at = configurable.get("run_started_at")
        if not isinstance(started_at, (int, float)):
            return None
        if configurable.get("wrapup_requested"):
            return None
        elapsed = time.time() - float(started_at)
        if elapsed >= self.timeout_seconds - self.warn_seconds:
            configurable["wrapup_requested"] = True
            return {
                "messages": [
                    HumanMessage(
                        content=(
                            "The time limit is approaching. Wrap up your work, "
                            "summarize progress, and stop making new changes."
                        )
                    )
                ]
            }
        return None

    async def abefore_model(self, state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
        return self.before_model(state, runtime)


def notify_step_limit_reached(state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
    configurable = configurable_from_runtime(runtime)
    max_steps = configurable.get("max_steps")
    if not isinstance(max_steps, int) or max_steps <= 0:
        return None
    steps = int(configurable.get("step_count", 0)) + 1
    configurable["step_count"] = steps
    if steps == max_steps:
        return {
            "messages": [
                HumanMessage(
                    content=f"Step limit ({max_steps}) reached. Wrap up and summarize your work now."
                )
            ]
        }
    return None


class NotifyStepLimitMiddleware(AgentMiddleware):
    name = "notify_step_limit"

    def before_model(self, state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
        return notify_step_limit_reached(state, runtime)

    async def abefore_model(self, state: dict[str, Any], runtime: Any) -> dict[str, Any] | None:
        return self.before_model(state, runtime)
