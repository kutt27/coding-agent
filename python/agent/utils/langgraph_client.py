from __future__ import annotations

import os
from typing import Any

from langgraph_sdk import get_client
from langgraph_sdk.client import LangGraphClient


def get_langgraph_client() -> LangGraphClient:
    url = os.environ.get("LANGGRAPH_URL", "http://localhost:2024")
    api_key = os.environ.get("LANGSMITH_API_KEY")
    if api_key:
        return get_client(url=url, api_key=api_key)
    return get_client(url=url)


async def get_thread_metadata(thread_id: str) -> dict[str, Any]:
    client = get_langgraph_client()
    thread = await client.threads.get(thread_id)
    metadata = thread.get("metadata") if isinstance(thread, dict) else None
    return dict(metadata) if isinstance(metadata, dict) else {}


async def update_thread_metadata(thread_id: str, metadata: dict[str, Any]) -> None:
    client = get_langgraph_client()
    await client.threads.update(thread_id, metadata=metadata)
