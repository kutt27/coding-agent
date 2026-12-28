from __future__ import annotations

from typing import Any

from langchain_core.runnables import RunnableConfig


def get_configurable(config: RunnableConfig | None) -> dict[str, Any]:
    if not config:
        return {}
    configurable = config.get("configurable") or {}
    return dict(configurable) if isinstance(configurable, dict) else {}


def get_thread_id(config: RunnableConfig | None) -> str | None:
    thread_id = get_configurable(config).get("thread_id")
    return thread_id if isinstance(thread_id, str) else None
