from __future__ import annotations

from typing import Any

from langchain_core.runnables import RunnableConfig


def get_agent_middleware_stack(config: RunnableConfig | None = None) -> list[Any]:
    """Return the agent middleware stack in execution order.

    Middleware is added in later phases (Phase E step E4).
    """
    _ = config
    return []


def get_reviewer_middleware_stack(config: RunnableConfig | None = None) -> list[Any]:
    _ = config
    return []
