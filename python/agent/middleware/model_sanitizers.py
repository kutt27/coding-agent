from __future__ import annotations

from typing import Any

from langchain.agents.middleware import AgentMiddleware
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage

from agent.middleware._utils import configurable_from_runtime

THINKING_BLOCK_TYPES = frozenset({"thinking", "redacted_thinking"})


def sanitize_fireworks_messages(messages: list[Any]) -> list[Any]:
    cleaned: list[Any] = []
    for message in messages:
        content = getattr(message, "content", None)
        if isinstance(message, AIMessage) and isinstance(content, str) and not content.strip():
            continue
        if cleaned and isinstance(message, HumanMessage) and isinstance(cleaned[-1], HumanMessage):
            previous = cleaned[-1]
            prev_content = previous.content if isinstance(previous.content, str) else str(previous.content)
            next_content = content if isinstance(content, str) else str(content)
            cleaned[-1] = HumanMessage(content=f"{prev_content}\n\n{next_content}".strip())
            continue
        cleaned.append(message)
    return cleaned


def sanitize_thinking_blocks(messages: list[Any]) -> list[Any]:
    cleaned: list[Any] = []
    for message in messages:
        content = getattr(message, "content", None)
        if isinstance(content, list):
            filtered = [
                block
                for block in content
                if not (isinstance(block, dict) and block.get("type") in THINKING_BLOCK_TYPES)
            ]
            if len(filtered) != len(content):
                message = message.model_copy(update={"content": filtered})
        cleaned.append(message)
    return cleaned


def _model_request_messages(request: Any) -> list[Any]:
    messages = getattr(request, "messages", None)
    return list(messages) if messages else []


class SubdirAgentsReadMiddleware(AgentMiddleware):
    name = "subdir_agents_read"

    def _prepare(self, request: Any) -> Any:
        configurable = configurable_from_runtime(getattr(request, "runtime", None))
        agents_md = configurable.get("agents_md")
        if not isinstance(agents_md, str) or not agents_md.strip():
            return request

        block = f"Repository instructions (AGENTS.md):\n{agents_md.strip()}"
        existing = getattr(request, "system_message", None)
        if existing is None:
            return request.override(system_message=SystemMessage(content=block))
        existing_content = existing.content if isinstance(existing.content, str) else str(existing.content)
        if block in existing_content:
            return request
        merged = SystemMessage(content=f"{existing_content}\n\n{block}")
        return request.override(system_message=merged)

    def wrap_model_call(self, request, handler):
        return handler(self._prepare(request))

    async def awrap_model_call(self, request, handler):
        return await handler(self._prepare(request))


class SanitizeFireworksMessagesMiddleware(AgentMiddleware):
    name = "sanitize_fireworks_messages"

    def _prepare(self, request: Any) -> Any:
        messages = _model_request_messages(request)
        cleaned = sanitize_fireworks_messages(messages)
        if len(cleaned) == len(messages):
            return request
        return request.override(messages=cleaned)

    def wrap_model_call(self, request, handler):
        return handler(self._prepare(request))

    async def awrap_model_call(self, request, handler):
        return await handler(self._prepare(request))


class SanitizeThinkingBlocksMiddleware(AgentMiddleware):
    name = "sanitize_thinking_blocks"

    def _prepare(self, request: Any) -> Any:
        messages = _model_request_messages(request)
        cleaned = sanitize_thinking_blocks(messages)
        if cleaned == messages:
            return request
        return request.override(messages=cleaned)

    def wrap_model_call(self, request, handler):
        return handler(self._prepare(request))

    async def awrap_model_call(self, request, handler):
        return await handler(self._prepare(request))
