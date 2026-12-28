from __future__ import annotations

from typing import Any

from langchain_core.runnables import RunnableConfig


def get_tools(config: RunnableConfig | None = None, *, surface: str = "agent") -> list[Any]:
    """Return the tool list for a given graph surface.

    Tools are registered in later phases (Phase E step E3).
    """
    _ = config, surface
    return []
