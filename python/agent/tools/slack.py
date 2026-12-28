from __future__ import annotations

import json
import os
from typing import Any

import httpx
from langchain_core.tools import tool

SLACK_API = "https://slack.com/api"


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=30.0)


async def _slack_call(method: str, payload: dict[str, Any]) -> dict[str, Any]:
    token = os.environ.get("SLACK_BOT_TOKEN")
    if not token:
        raise RuntimeError("SLACK_BOT_TOKEN is not configured")
    async with _client() as client:
        response = await client.post(
            f"{SLACK_API}/{method}",
            headers={"Authorization": f"Bearer {token}"},
            json=payload,
        )
    data = response.json()
    if not data.get("ok"):
        raise RuntimeError(f"Slack API error: {data.get('error', 'unknown_error')}")
    return data


def _error(exc: Exception) -> str:
    return json.dumps({"error": str(exc)})


@tool
async def slack_thread_reply(channel: str, thread_ts: str, text: str) -> str:
    """Reply in an existing Slack thread."""
    try:
        data = await _slack_call(
            "chat.postMessage",
            {"channel": channel, "thread_ts": thread_ts, "text": text},
        )
        return json.dumps({"ok": True, "ts": data.get("ts")})
    except Exception as exc:
        return _error(exc)


@tool
async def slack_start_new_thread(channel: str, text: str) -> str:
    """Start a new Slack message (and thread) in a channel."""
    try:
        data = await _slack_call("chat.postMessage", {"channel": channel, "text": text})
        return json.dumps({"ok": True, "ts": data.get("ts")})
    except Exception as exc:
        return _error(exc)


@tool
async def slack_add_reaction(channel: str, timestamp: str, name: str = "eyes") -> str:
    """Add an emoji reaction to a Slack message."""
    try:
        await _slack_call(
            "reactions.add",
            {"channel": channel, "timestamp": timestamp, "name": name},
        )
        return json.dumps({"ok": True})
    except Exception as exc:
        return _error(exc)


@tool
async def slack_read_thread_messages(channel: str, thread_ts: str) -> str:
    """Read the messages in a Slack thread."""
    try:
        data = await _slack_call("conversations.replies", {"channel": channel, "ts": thread_ts})
        messages = [
            {
                "user": message.get("user"),
                "text": message.get("text"),
                "ts": message.get("ts"),
                "bot_id": message.get("bot_id"),
            }
            for message in data.get("messages", [])
        ]
        return json.dumps({"messages": messages})
    except Exception as exc:
        return _error(exc)
