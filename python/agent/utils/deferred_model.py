from __future__ import annotations

from typing import Any

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.outputs import ChatResult


class DeferredErrorModel(BaseChatModel):
    """A chat model that defers configuration errors until invocation time."""

    error: str = "Model is not configured"

    @property
    def _llm_type(self) -> str:
        return "deferred-error"

    def _generate(
        self,
        messages: list[Any],
        stop: list[str] | None = None,
        run_manager: Any = None,
        **kwargs: Any,
    ) -> ChatResult:
        raise RuntimeError(self.error)
