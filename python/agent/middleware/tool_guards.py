from __future__ import annotations

import dataclasses
from typing import Any

from langchain.agents.middleware import AgentMiddleware
from langchain_core.messages import ToolMessage

from agent.middleware._utils import (
    blocked_tool_message,
    configurable_from_runtime,
    tool_call_name,
)

PLAN_TOOLS = frozenset({"enter_plan_mode", "save_plan"})
PROTECTED_BRANCHES = ("main", "master")


def _with_tool_call(request: Any, tool_call: dict[str, Any]) -> Any:
    if dataclasses.is_dataclass(request):
        return dataclasses.replace(request, tool_call=tool_call)
    try:
        setattr(request, "tool_call", tool_call)
    except Exception:
        pass
    return request


class SanitizeToolInputsMiddleware(AgentMiddleware):
    name = "sanitize_tool_inputs"

    @classmethod
    def _clean(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.replace("\x00", "")
        if isinstance(value, dict):
            return {key: cls._clean(item) for key, item in value.items()}
        if isinstance(value, list):
            return [cls._clean(item) for item in value]
        return value

    def _prepare(self, request: Any) -> Any:
        tool_call = dict(getattr(request, "tool_call", None) or {})
        args = tool_call.get("args")
        if isinstance(args, dict):
            tool_call["args"] = self._clean(args)
            return _with_tool_call(request, tool_call)
        return request

    def wrap_tool_call(self, request, handler):
        return handler(self._prepare(request))

    async def awrap_tool_call(self, request, handler):
        return await handler(self._prepare(request))


class ToolArtifactMiddleware(AgentMiddleware):
    name = "tool_artifact"

    def __init__(self, max_chars: int = 20_000):
        self.max_chars = max_chars

    def _truncate(self, result: Any) -> Any:
        if (
            isinstance(result, ToolMessage)
            and isinstance(result.content, str)
            and len(result.content) > self.max_chars
        ):
            omitted = len(result.content) - self.max_chars
            truncated = f"{result.content[: self.max_chars]}\n\n[truncated {omitted} chars]"
            return result.model_copy(update={"content": truncated})
        return result

    def wrap_tool_call(self, request, handler):
        return self._truncate(handler(request))

    async def awrap_tool_call(self, request, handler):
        return self._truncate(await handler(request))


class PullRequestCreationGuardMiddleware(AgentMiddleware):
    name = "pr_creation_guard"

    def _check(self, request: Any) -> ToolMessage | None:
        if tool_call_name(request) != "open_pull_request":
            return None
        configurable = configurable_from_runtime(getattr(request, "runtime", None))
        if configurable.get("create_prs") is False:
            return blocked_tool_message(
                request,
                "Pull request creation is disabled for this run. Make the changes locally and report back instead.",
            )
        return None

    def wrap_tool_call(self, request, handler):
        blocked = self._check(request)
        if blocked is not None:
            return blocked
        return handler(request)

    async def awrap_tool_call(self, request, handler):
        blocked = self._check(request)
        if blocked is not None:
            return blocked
        return await handler(request)


class WorkflowPushGuardMiddleware(AgentMiddleware):
    name = "workflow_push_guard"

    def _check(self, request: Any) -> ToolMessage | None:
        tool_call = getattr(request, "tool_call", None) or {}
        args = tool_call.get("args") or {}
        command = args.get("command") or args.get("cmd") or ""
        if not isinstance(command, str):
            return None
        lowered = command.lower()
        if "git push" not in lowered:
            return None

        configurable = configurable_from_runtime(getattr(request, "runtime", None))
        if configurable.get("allow_protected_push") is True:
            return None

        stripped = lowered.strip()
        pushes_protected = any(
            f" {branch}" in lowered or stripped.endswith(f"git push {branch}")
            for branch in PROTECTED_BRANCHES
        )
        if stripped.endswith(("git push", "git push origin")) or " --all" in lowered:
            pushes_protected = True

        if pushes_protected:
            return blocked_tool_message(
                request,
                "Blocked: pushing to protected branches (main/master) requires explicit approval.",
            )
        return None

    def wrap_tool_call(self, request, handler):
        blocked = self._check(request)
        if blocked is not None:
            return blocked
        return handler(request)

    async def awrap_tool_call(self, request, handler):
        blocked = self._check(request)
        if blocked is not None:
            return blocked
        return await handler(request)


class PlanModeMiddleware(AgentMiddleware):
    name = "plan_mode"

    def _check(self, request: Any) -> ToolMessage | None:
        configurable = configurable_from_runtime(getattr(request, "runtime", None))
        if not configurable.get("plan_mode"):
            return None
        if configurable.get("plan_status") == "approved":
            return None

        name = tool_call_name(request)
        if name in PLAN_TOOLS:
            return None
        return blocked_tool_message(
            request,
            "Plan mode is active: only enter_plan_mode and save_plan are available until the plan is approved.",
        )

    def wrap_tool_call(self, request, handler):
        blocked = self._check(request)
        if blocked is not None:
            return blocked
        return handler(request)

    async def awrap_tool_call(self, request, handler):
        blocked = self._check(request)
        if blocked is not None:
            return blocked
        return await handler(request)
