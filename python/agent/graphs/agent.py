from __future__ import annotations

from langchain_core.runnables import RunnableConfig

from agent.server import get_agent


def traced_agent(config: RunnableConfig | None = None):
    return get_agent(config or {})
