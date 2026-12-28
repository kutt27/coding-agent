from __future__ import annotations

from langchain_core.runnables import RunnableConfig

from agent.chat import get_chat_agent


def traced_chat_agent(config: RunnableConfig | None = None):
    return get_chat_agent(config or {})
