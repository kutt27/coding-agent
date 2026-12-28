from __future__ import annotations

from langchain_core.runnables import RunnableConfig

from agent.reviewer import get_reviewer_agent


def traced_reviewer_agent(config: RunnableConfig | None = None):
    return get_reviewer_agent(config or {})
