from __future__ import annotations

import os
from functools import lru_cache

from langchain_core.language_models.chat_models import BaseChatModel

from agent.utils.deferred_model import DeferredErrorModel

DEFAULT_MODEL = "claude-sonnet-4-5"
DEFAULT_EFFORT = "medium"
MAX_TOKENS = 8192


def normalize_model_id(model: str | None) -> str:
    if not model:
        return DEFAULT_MODEL
    model = model.strip()
    if ":" in model:
        return model.split(":", 1)[1]
    return model


def provider_for_model(model_id: str) -> str:
    lowered = model_id.lower()
    if lowered.startswith(("gpt", "o1", "o3", "o4")):
        return "openai"
    if lowered.startswith("gemini"):
        return "google"
    if lowered.startswith(("kimi", "fireworks")):
        return "fireworks"
    return "anthropic"


def _construct_model(provider: str, model_id: str, effort: str | None) -> BaseChatModel:
    if provider == "openai":
        from langchain_openai import ChatOpenAI

        return ChatOpenAI(model=model_id, max_tokens=MAX_TOKENS)

    if provider == "google":
        from langchain_google_genai import ChatGoogleGenerativeAI

        return ChatGoogleGenerativeAI(model=model_id, max_output_tokens=MAX_TOKENS)

    if provider == "fireworks":
        from langchain_fireworks import ChatFireworks

        return ChatFireworks(model=model_id, max_tokens=MAX_TOKENS)

    from langchain_anthropic import ChatAnthropic

    kwargs: dict[str, object] = {"model": model_id, "max_tokens": MAX_TOKENS}
    if effort and effort.lower() == "high":
        kwargs["temperature"] = 0
    return ChatAnthropic(**kwargs)


@lru_cache(maxsize=32)
def _cached_model(provider: str, model_id: str, effort: str | None) -> BaseChatModel:
    try:
        return _construct_model(provider, model_id, effort)
    except Exception as exc:
        return DeferredErrorModel(
            error=f"Failed to construct {provider} model '{model_id}': {exc}"
        )


def build_model(
    model: str | None = None,
    effort: str | None = None,
    *,
    use_cache: bool = True,
) -> BaseChatModel:
    model_id = normalize_model_id(model)
    provider = provider_for_model(model_id)
    if use_cache:
        return _cached_model(provider, model_id, effort)
    try:
        return _construct_model(provider, model_id, effort)
    except Exception as exc:
        return DeferredErrorModel(
            error=f"Failed to construct {provider} model '{model_id}': {exc}"
        )


def clear_model_cache() -> None:
    _cached_model.cache_clear()


def has_provider_credentials(provider: str) -> bool:
    env_var = {
        "anthropic": "ANTHROPIC_API_KEY",
        "openai": "OPENAI_API_KEY",
        "google": "GOOGLE_API_KEY",
        "fireworks": "FIREWORKS_API_KEY",
    }.get(provider)
    return bool(env_var and os.environ.get(env_var))
