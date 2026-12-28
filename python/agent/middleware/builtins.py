from __future__ import annotations

import os
from typing import Any

from langchain.agents.middleware import (
    ModelCallLimitMiddleware,
    ModelFallbackMiddleware,
    ToolErrorMiddleware,
    ToolRetryMiddleware,
)
from langchain_core.language_models.chat_models import BaseChatModel

from agent.utils.model import build_model

DEFAULT_MAX_MODEL_CALLS = 100
DEFAULT_FALLBACK_MODEL = "claude-haiku-4-5"


def build_model_call_limit_middleware(configurable: dict[str, Any] | None = None):
    configurable = configurable or {}
    limit = configurable.get("max_model_calls", DEFAULT_MAX_MODEL_CALLS)
    try:
        run_limit = max(int(limit), 1)
    except (TypeError, ValueError):
        run_limit = DEFAULT_MAX_MODEL_CALLS
    return ModelCallLimitMiddleware(run_limit=run_limit, exit_behavior="end")


def _handle_tool_error(error: Exception, request: Any) -> str:
    return f"Tool error ({type(error).__name__}): {error}"


async def _handle_tool_error_async(error: Exception, request: Any) -> str:
    return _handle_tool_error(error, request)


def build_tool_error_middleware():
    return ToolErrorMiddleware(
        on_error=_handle_tool_error,
        aon_error=_handle_tool_error_async,
    )


def build_tool_retry_middleware():
    return ToolRetryMiddleware(max_retries=2)


def build_model_fallback_middleware(
    primary_model: BaseChatModel,
    configurable: dict[str, Any] | None = None,
):
    configurable = configurable or {}
    fallback_id = (
        configurable.get("fallback_model")
        or os.environ.get("FALLBACK_MODEL")
        or DEFAULT_FALLBACK_MODEL
    )
    fallback_model = build_model(str(fallback_id), configurable.get("effort"))
    return ModelFallbackMiddleware(primary_model, fallback_model)
