from __future__ import annotations

import pytest

from agent.prompt import (
    build_agent_prompt,
    build_analyzer_prompt,
    build_chat_prompt,
    build_reviewer_prompt,
    build_scheduler_prompt,
)
from agent.utils.deferred_model import DeferredErrorModel
from agent.utils.model import (
    DEFAULT_MODEL,
    build_model,
    clear_model_cache,
    normalize_model_id,
    provider_for_model,
)


@pytest.fixture(autouse=True)
def _clear_cache():
    clear_model_cache()
    yield
    clear_model_cache()


def test_normalize_model_id():
    assert normalize_model_id(None) == DEFAULT_MODEL
    assert normalize_model_id("") == DEFAULT_MODEL
    assert normalize_model_id("claude-opus-4-5") == "claude-opus-4-5"
    assert normalize_model_id("anthropic:claude-opus-4-5") == "claude-opus-4-5"
    assert normalize_model_id("openai:gpt-5") == "gpt-5"


def test_provider_for_model():
    assert provider_for_model("claude-sonnet-4-5") == "anthropic"
    assert provider_for_model("gpt-5") == "openai"
    assert provider_for_model("o3-mini") == "openai"
    assert provider_for_model("gemini-2.5-pro") == "google"
    assert provider_for_model("kimi-k2") == "fireworks"


def test_build_model_defers_when_credentials_missing(monkeypatch):
    for var in ("ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GOOGLE_API_KEY", "FIREWORKS_API_KEY"):
        monkeypatch.delenv(var, raising=False)

    model = build_model("claude-sonnet-4-5", use_cache=False)
    if isinstance(model, DeferredErrorModel):
        with pytest.raises(RuntimeError, match="Failed to construct"):
            model.invoke("hello")


def test_build_model_caches_instances(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    first = build_model("claude-sonnet-4-5")
    second = build_model("claude-sonnet-4-5")
    assert first is second


def test_prompt_builders_include_context():
    prompt = build_agent_prompt(
        repo={"fullName": "acme/widgets"},
        github_login="alice",
        source="slack",
        instructions="Always run tests.",
    )
    assert "Repository: acme/widgets" in prompt
    assert "GitHub user: alice" in prompt
    assert "Request source: slack" in prompt
    assert "Always run tests." in prompt

    assert "acme/widgets" in build_agent_prompt(repo="acme/widgets")
    assert "#12" in build_reviewer_prompt(repo={"owner": "acme", "name": "widgets"}, pr_number=12)
    assert "acme/widgets" in build_analyzer_prompt(repo={"fullName": "acme/widgets"})
    assert "#12" in build_chat_prompt(repo={"fullName": "acme/widgets"}, pr_number=12)
    assert "acme/widgets" in build_scheduler_prompt(repo={"fullName": "acme/widgets"})
