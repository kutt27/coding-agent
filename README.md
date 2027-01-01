# Open SWE

Open-source coding-agent framework built on LangGraph + Deep Agents. Each conversation
thread runs an isolated sandbox and the agent is invoked from Slack, Linear, GitHub,
the dashboard, or schedules. A separate reviewer graph reviews pull requests and an
analyzer graph learns per-repo review style.

## Architecture

- `python/` — agent orchestration: LangGraph graphs (`agent`, `reviewer`, `analyzer`, `chat`, `scheduler`), tools, middleware stack, sandbox providers, review system
- `ts/` — TypeScript web server (Hono): webhooks, dashboard API, OAuth, JWT sessions, Drizzle/Postgres data layer
- `shared/` — shared TypeScript types and Zod validation
- `ui/` — React dashboard frontend (Vite + TanStack Router): threads, thread detail with streaming, reviews, profile

The TypeScript server talks to the Python LangGraph server over HTTP via
`@langchain/langgraph-sdk` (`LANGGRAPH_URL`).

## Quick start

See [docs/INSTALLATION.md](docs/INSTALLATION.md) and
[docs/CUSTOMIZATION.md](docs/CUSTOMIZATION.md).

```bash
pnpm install && pnpm --filter @open-swe/shared build
cd python && uv sync && cd ..
cd python && uv run langgraph dev --no-browser      # :2024
pnpm --filter @open-swe/ts dev                     # :3000
pnpm --filter @open-swe/ui dev                     # :5173
```

Or with Docker: `docker compose up --build`.

## Tests

```bash
pnpm -r run typecheck && pnpm -r run test
cd python && uv run ruff check agent tests && uv run pytest -q
```
