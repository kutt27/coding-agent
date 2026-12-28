from __future__ import annotations

from typing import Any

from deepagents import create_deep_agent
from langchain_core.runnables import RunnableConfig

from agent.config import get_configurable
from agent.middleware import get_agent_middleware_stack
from agent.prompt import build_agent_prompt
from agent.tools import get_tools
from agent.utils.model import build_model
from agent.utils.sandbox import ensure_sandbox_for_thread


def build_subagents(config: RunnableConfig | None = None) -> list[dict[str, Any]]:
    _ = config
    return [
        {
            "name": "general-purpose",
            "description": "General-purpose subagent for focused research and implementation tasks.",
            "system_prompt": (
                "You are a focused general-purpose subagent working for Open SWE. "
                "Complete the delegated task and report back concisely."
            ),
        },
        {
            "name": "browser",
            "description": "Browser automation subagent for reading web pages and testing UI flows.",
            "system_prompt": (
                "You are a browser automation subagent working for Open SWE. "
                "Navigate, inspect, and report findings clearly."
            ),
        },
    ]


def get_agent(config: RunnableConfig | None = None):
    configurable = get_configurable(config)
    model = build_model(
        configurable.get("model"),
        configurable.get("effort"),
    )
    system_prompt = build_agent_prompt(
        repo=configurable.get("repo"),
        github_login=configurable.get("github_login"),
        source=configurable.get("source"),
    )

    thread_id = configurable.get("thread_id")
    if isinstance(thread_id, str) and thread_id:
        try:
            ensure_sandbox_for_thread(
                thread_id,
                configurable=configurable,
                repo=configurable.get("repo"),
                github_token=configurable.get("github_token"),
            )
        except Exception:
            # Sandbox creation failures are surfaced on first tool use instead.
            pass

    return create_deep_agent(
        model=model,
        system_prompt=system_prompt,
        tools=get_tools(config, surface="agent"),
        subagents=build_subagents(config),
        middleware=get_agent_middleware_stack(config),
        name="open_swe_agent",
    )
