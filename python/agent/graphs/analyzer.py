from __future__ import annotations

from langchain_core.runnables import RunnableConfig

from agent.analyzer import get_analyzer


def traced_analyzer(config: RunnableConfig | None = None):
    return get_analyzer(config or {})
