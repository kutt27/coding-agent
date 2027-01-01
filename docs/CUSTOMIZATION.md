# Customization

## Model catalog

The dashboard model list lives in `ts/src/routes/dashboard/options.ts`
(`MODEL_OPTIONS`). Each entry has `id`, `label`, `efforts`, `defaultEffort`, and
`supportsImages`. Model ids are resolved in `python/agent/utils/model.py`:

- `claude-*` → Anthropic (`ANTHROPIC_API_KEY`)
- `gpt-*`, `o1/o3/o4-*` → OpenAI (`OPENAI_API_KEY`)
- `gemini-*` → Google (`GOOGLE_API_KEY`)
- `kimi-*` / `fireworks-*` → Fireworks (`FIREWORKS_API_KEY`)

`FALLBACK_MODEL` (or per-run `configurable.fallback_model`) sets the fallback used by
`ModelFallbackMiddleware`.

## Prompts

System prompts are built in `python/agent/prompt.py`:
`build_agent_prompt`, `build_reviewer_prompt`, `build_analyzer_prompt`,
`build_chat_prompt`, `build_scheduler_prompt`.

Per-repo agent instructions are stored via the dashboard (`/agent-instructions`)
and can be passed to the agent as `configurable.agents_md` (read by
`SubdirAgentsReadMiddleware` and included in prompts).

Per-repo review style guidance is stored via `/review-styles` (`custom_prompt`,
`analysis_summary`).

## Tools

Register tools in `python/agent/tools/__init__.py` (`get_tools(config, surface)`).
Surfaces: `agent`, `reviewer`, `analyzer`, `chat`, `scheduler`. Tools that need run
context take a `runtime: ToolRuntime` parameter (auto-injected, hidden from the
model schema); use the helpers in `agent/tools/_context.py`.

## Middleware

The agent middleware stack is assembled in `python/agent/middleware/__init__.py`
(`get_agent_middleware_stack`) in a deliberate order:

1. PrepareAgentRunMiddleware
2. SanitizeToolInputsMiddleware
3. ModelCallLimitMiddleware (`max_model_calls`, default 100)
4. ToolErrorMiddleware
5. SubdirAgentsReadMiddleware
6. ToolRetryMiddleware
7. ToolArtifactMiddleware
8. PullRequestCreationGuardMiddleware (`create_prs`)
9. WorkflowPushGuardMiddleware (`allow_protected_push`)
10. RefreshGithubProxyMiddleware
11. CheckMessageQueueMiddleware (`message_queue`)
12. SlackAssistantStatusMiddleware
13. TimeoutWrapupMiddleware (`run_started_at`)
14. NotifyStepLimitMiddleware (`max_steps`)
15. ModelFallbackMiddleware
16. PlanModeMiddleware (`plan_mode` / `plan_status`)
17. SanitizeFireworksMessagesMiddleware
18. SanitizeThinkingBlocksMiddleware

Subclass `AgentMiddleware` (langchain v1 hooks: `before_model`, `wrap_model_call`,
`wrap_tool_call`, and async variants) to add your own.

## Sandbox providers

Select via `SANDBOX_PROVIDER` env or `configurable.sandbox_provider`:
`local`, `langsmith`, `e2b`, `modal`, `daytona`, `runloop`.
Add or replace a provider with `register_provider_factory(name, factory)` in
`python/agent/utils/sandbox.py`. Local sandboxes execute in a per-thread temp
workdir; LangSmith sandboxes receive `GH_TOKEN=dummy` and route GitHub traffic
through a token-injecting proxy (`github_proxy_env`).

## Review behavior

- Findings are stored in thread metadata and shaped by
  `python/agent/review/findings.py`.
- `python/agent/review/diff.py` validates finding lines against the PR diff
  (LEFT/RIGHT sides).
- `python/agent/review/publish.py` posts a single GitHub review with inline comments.
- `python/agent/review/reconcile.py` syncs finding status with GitHub review threads.

## Team settings

`GET/PUT /dashboard/api/team-settings` (admin) controls draft PR review, summaries,
trace links, default models/efforts, and org guidelines. `CONFIGURED_ADMINS` lists
admin GitHub logins.
