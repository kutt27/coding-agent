from __future__ import annotations

from deepagents import create_deep_agent
from langchain_core.runnables import RunnableConfig

from agent.config import get_configurable
from agent.prompt import build_chat_prompt
from agent.tools import get_tools
from agent.utils.model import build_model


def get_chat_agent(config: RunnableConfig | None = None):
    configurable = get_configurable(config)
    model = build_model(
        configurable.get("model"),
        configurable.get("effort"),
    )

    return create_deep_agent(
        model=model,
        system_prompt=build_chat_prompt(
            repo=configurable.get("repo"),
            pr_number=configurable.get("pr_number"),
        ),
        tools=get_tools(config, surface="chat"),
        name="open_swe_chat",
    )
