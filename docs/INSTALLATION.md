# Installation

Open SWE runs as two services plus Postgres:

| Service | Directory | Port | Purpose |
|---|---|---|---|
| Web server (TypeScript) | `ts/` | 3000 | Webhooks, OAuth, dashboard API |
| Agent server (Python LangGraph) | `python/` | 2024 | Agent, reviewer, analyzer, chat, scheduler graphs |
| Postgres | — | 5432 | Users, profiles, settings, schedules, credentials |

## Prerequisites

- Node.js 22+ and pnpm 10 (`npm install -g pnpm@10`)
- Python 3.12 + [uv](https://docs.astral.sh/uv/)
- Postgres 16 (local install or Docker)

## 1. Install dependencies

```bash
pnpm install
cd shared && pnpm build && cd ..
cd python && uv sync && cd ..
```

## 2. Configure the web server (`ts/.env`)

Copy `ts/.env.example` to `ts/.env` and fill in the values. Required by the env
schema at `ts/src/config/env.ts`:

| Variable | Notes |
|---|---|
| `DATABASE_URL` | e.g. `postgres://postgres:postgres@localhost:5432/open-swe` |
| `LANGGRAPH_URL` | `http://localhost:2024` in dev |
| `DASHBOARD_BASE_URL` | Frontend origin, e.g. `http://localhost:5173` |
| `DASHBOARD_API_BASE_URL` | Optional; public URL of this server for OAuth redirect URIs (defaults to `http://localhost:$PORT`) |
| `DASHBOARD_JWT_SECRET` | Random secret for session JWTs |
| `TOKEN_ENCRYPTION_KEY` | Random secret; comma-separate multiple keys for rotation |
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_INSTALLATION_ID`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` | GitHub App + OAuth credentials |
| `GITHUB_WEBHOOK_SECRET` | GitHub webhook secret |
| `SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN`, `SLACK_BOT_USER_ID`, `SLACK_BOT_USERNAME` | Slack app |
| `LINEAR_WEBHOOK_SECRET` | Linear webhook signing secret |

Optional: `SLACK_CLIENT_ID`/`SLACK_CLIENT_SECRET` (Slack OAuth linking),
`NOTION_CLIENT_ID`/`NOTION_CLIENT_SECRET` (Notion OAuth), `LINEAR_API_KEY`,
`RUN_COMPLETE_WEBHOOK_SECRET`, `CONFIGURED_ADMINS` (comma-separated GitHub logins),
`ALLOWED_GITHUB_ORGS`, `DEFAULT_REPO_OWNER`/`DEFAULT_REPO_NAME`.

Generate secrets with:

```bash
openssl rand -hex 32
```

## 3. Configure the agent server (`python/.env`)

Copy `python/.env.example` to `python/.env`. Minimum for local runs: one model
provider key (`ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, etc.) and `GITHUB_TOKEN`.
`SANDBOX_PROVIDER=local` (default) needs no extra credentials.

## 4. Apply database migrations

```bash
pnpm --filter @open-swe/ts run db:migrate
```

(Requires `DATABASE_URL` to be reachable; `db:generate` creates new migrations from
`ts/src/db/schema.ts`.)

## 5. Run locally

```bash
# Terminal 1 — agent server (http://localhost:2024)
cd python && uv run langgraph dev --no-browser

# Terminal 2 — web server (http://localhost:3000)
set -a; source ts/.env; set +a
pnpm --filter @open-swe/ts dev

# Terminal 3 — dashboard UI (http://localhost:5173, proxies /dashboard/api to :3000)
pnpm --filter @open-swe/ui dev

# Health check
curl http://localhost:3000/health
```

Set `DASHBOARD_BASE_URL=http://localhost:5173` in `ts/.env` so OAuth redirects return
to the UI. Build the UI for production with `pnpm --filter @open-swe/ui build`
(static output in `ui/dist`).

Webhook endpoints to expose to external services (use a tunnel such as ngrok in dev):

- `POST /webhooks/slack` and `POST /webhooks/slack/interactivity`
- `POST /webhooks/linear`
- `POST /webhooks/github`
- `POST /webhooks/run-complete?token=$RUN_COMPLETE_WEBHOOK_SECRET`

## 6. Docker Compose

```bash
docker compose up --build
```

- `postgres` — `localhost:5432`
- `langgraph` — `localhost:2024`
- `web` — `localhost:3000` (reads `ts/.env` if present; otherwise pass env vars)

Pass model keys via your shell environment or a root `.env` file.

## Verification checklist

```bash
pnpm --filter @open-swe/shared build
pnpm -r run typecheck
pnpm -r run test
cd python && uv run ruff check agent tests && uv run pytest -q
docker compose config
```
