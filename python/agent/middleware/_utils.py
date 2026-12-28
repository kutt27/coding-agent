from __future__ import annotations

from typing import Any

from langchain_core.messages import ToolMessage


def configurable_from_runtime(runtime: Any) -> dict[str, Any]:
    config = getattr(runtime, "config", None) or {}
    configurable = config.get("configurable") if isinstance(config, dict) else None
    return configurable if isinstance(configurable, dict) else {}


def blocked_tool_message(request: Any, content: str) -> ToolMessage:
    tool_call = getattr(request, "tool_call", None) or {}
    return ToolMessage(
        content=content,
        tool_call_id=str(tool_call.get("id", "")),
        name=tool_call.get("name"),
    )


def tool_call_name(request: Any) -> str:
    tool_call = getattr(request, "tool_call", None) or {}
    name = tool_call.get("name")
    return str(name) if name else ""
