from __future__ import annotations

from langchain_core.runnables import RunnableConfig

from agent.scheduler import get_scheduler as get_scheduler_graph


def get_scheduler(config: RunnableConfig | None = None):
    return get_scheduler_graph(config or {})
