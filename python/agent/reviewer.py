from __future__ import annotations

from deepagents import create_deep_agent
from langchain_core.runnables import RunnableConfig

from agent.config import get_configurable
from agent.middleware import get_reviewer_middleware_stack
from agent.prompt import build_reviewer_prompt
from agent.tools import get_tools
from agent.utils.model import build_model


def get_reviewer_agent(config: RunnableConfig | None = None):
    configurable = get_configurable(config)
    model = build_model(
        configurable.get("model"),
        configurable.get("effort"),
    )
    system_prompt = build_reviewer_prompt(
        repo=configurable.get("repo"),
        pr_number=configurable.get("pr_number"),
        guidelines=configurable.get("guidelines"),
    )

    return create_deep_agent(
        model=model,
        system_prompt=system_prompt,
        tools=get_tools(config, surface="reviewer"),
        middleware=get_reviewer_middleware_stack(config),
        name="open_swe_reviewer",
    )
