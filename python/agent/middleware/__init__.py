from __future__ import annotations

from types import SimpleNamespace
from typing import Any

from langchain_core.runnables import RunnableConfig

from agent.middleware._utils import configurable_from_runtime
from agent.middleware.builtins import (
    build_model_call_limit_middleware,
    build_model_fallback_middleware,
    build_tool_error_middleware,
    build_tool_retry_middleware,
)
from agent.middleware.lifecycle import (
    CheckMessageQueueMiddleware,
    NotifyStepLimitMiddleware,
    PrepareAgentRunMiddleware,
    RefreshGithubProxyMiddleware,
    SlackAssistantStatusMiddleware,
    TimeoutWrapupMiddleware,
)
from agent.middleware.model_sanitizers import (
    SanitizeFireworksMessagesMiddleware,
    SanitizeThinkingBlocksMiddleware,
    SubdirAgentsReadMiddleware,
)
from agent.middleware.tool_guards import (
    PlanModeMiddleware,
    PullRequestCreationGuardMiddleware,
    SanitizeToolInputsMiddleware,
    ToolArtifactMiddleware,
    WorkflowPushGuardMiddleware,
)
from agent.utils.model import build_model


def _config_from_config(config: RunnableConfig | None) -> dict[str, Any]:
    if not config:
        return {}
    configurable = config.get("configurable")
    return dict(configurable) if isinstance(configurable, dict) else {}


def get_agent_middleware_stack(config: RunnableConfig | None = None) -> list[Any]:
    configurable = _config_from_config(config)
    primary_model = build_model(configurable.get("model"), configurable.get("effort"))

    return [
        PrepareAgentRunMiddleware(),
        SanitizeToolInputsMiddleware(),
        build_model_call_limit_middleware(configurable),
        build_tool_error_middleware(),
        SubdirAgentsReadMiddleware(),
        build_tool_retry_middleware(),
        ToolArtifactMiddleware(),
        PullRequestCreationGuardMiddleware(),
        WorkflowPushGuardMiddleware(),
        RefreshGithubProxyMiddleware(),
        CheckMessageQueueMiddleware(),
        SlackAssistantStatusMiddleware(),
        TimeoutWrapupMiddleware(),
        NotifyStepLimitMiddleware(),
        build_model_fallback_middleware(primary_model, configurable),
        PlanModeMiddleware(),
        SanitizeFireworksMessagesMiddleware(),
        SanitizeThinkingBlocksMiddleware(),
    ]


def get_reviewer_middleware_stack(config: RunnableConfig | None = None) -> list[Any]:
    configurable = _config_from_config(config)
    return [
        SanitizeToolInputsMiddleware(),
        build_model_call_limit_middleware(configurable),
        build_tool_error_middleware(),
        build_tool_retry_middleware(),
        ToolArtifactMiddleware(),
        SanitizeFireworksMessagesMiddleware(),
        SanitizeThinkingBlocksMiddleware(),
    ]
