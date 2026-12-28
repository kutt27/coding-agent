from __future__ import annotations

from deepagents import create_deep_agent
from langchain_core.runnables import RunnableConfig

from agent.config import get_configurable
from agent.prompt import build_scheduler_prompt
from agent.tools import get_tools
from agent.utils.model import build_model


def get_scheduler(config: RunnableConfig | None = None):
    configurable = get_configurable(config)
    model = build_model(
        configurable.get("model"),
        configurable.get("effort"),
    )

    return create_deep_agent(
        model=model,
        system_prompt=build_scheduler_prompt(repo=configurable.get("repo")),
        tools=get_tools(config, surface="scheduler"),
        name="open_swe_scheduler",
    )
