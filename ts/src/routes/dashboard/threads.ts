import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { messageInputSchema } from "@open-swe/shared";
import { env } from "../../config/env.js";
import { parseRepoFullName } from "../../lib/repo.js";
import { buildThreadSummary } from "../../lib/thread-summary.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import { fetchPrDiff } from "../../services/github.js";
import {
  cancelRun,
  deleteThread,
  dispatchAgentRun,
  getThread,
  getThreadHistory,
  getThreadState,
  listRuns,
  searchThreads,
  streamThreadEvents,
  updateThreadMetadata,
} from "../../services/langgraph.js";

export const threadRoutes = new Hono<AppEnv>();

threadRoutes.get("/threads", requireSession, async (c) => {
  const session = c.get("session");
  const threads = await searchThreads({ github_login: session.sub });
  return c.json(threads.map((thread) => buildThreadSummary(thread, session.sub)));
});

threadRoutes.get("/threads/sidebar", requireSession, async (c) => {
  const session = c.get("session");
  const threads = await searchThreads({ github_login: session.sub });
  const summaries = threads
    .map((thread) => buildThreadSummary(thread, session.sub))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 50);
  return c.json(summaries);
});

threadRoutes.get("/threads/page", requireSession, async (c) => {
  const session = c.get("session");
  const rawLimit = Number(c.req.query("limit") ?? 20);
  const rawOffset = Number(c.req.query("offset") ?? 0);
  const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 20, 1), 100);
  const offset = Math.max(Number.isFinite(rawOffset) ? Math.trunc(rawOffset) : 0, 0);

  const threads = await searchThreads({ github_login: session.sub }, { limit, offset });
  const summaries = threads.map((thread) => buildThreadSummary(thread, session.sub));
  return c.json({
    threads: summaries,
    limit,
    offset,
    nextOffset: summaries.length === limit ? offset + limit : null,
  });
});

threadRoutes.get("/threads/:threadId", requireSession, async (c) => {
  const session = c.get("session");
  const { threadId } = c.req.param();

  const thread = await getThread(threadId);
  if (!thread || typeof thread.thread_id !== "string") {
    return c.json({ error: "Thread not found" }, 404);
  }

  const state = await getThreadState(threadId);
  return c.json({ ...buildThreadSummary(thread, session.sub), state });
});

threadRoutes.get("/threads/:threadId/pr-diff", requireSession, async (c) => {
  const { threadId } = c.req.param();
  const thread = await getThread(threadId);
  if (!thread || typeof thread.thread_id !== "string") {
    return c.json({ error: "Thread not found" }, 404);
  }

  const metadata = (thread.metadata ?? {}) as Record<string, unknown>;
  const fullName =
    typeof metadata.repo_full_name === "string"
      ? metadata.repo_full_name
      : typeof metadata.repo === "string"
        ? metadata.repo
        : null;
  const pr = metadata.pr as { number?: number } | undefined;
  const repo = fullName ? parseRepoFullName(fullName) : null;
  if (!repo || !pr?.number) {
    return c.json({ error: "Thread has no pull request" }, 404);
  }

  const diff = await fetchPrDiff(repo.owner, repo.name, pr.number);
  return c.text(diff, 200, { "Content-Type": "text/plain; charset=utf-8" });
});

threadRoutes.get("/threads/:threadId/recovery.patch", requireSession, async (c) => {
  const { threadId } = c.req.param();
  const thread = await getThread(threadId);
  if (!thread || typeof thread.thread_id !== "string") {
    return c.json({ error: "Thread not found" }, 404);
  }

  const metadata = (thread.metadata ?? {}) as Record<string, unknown>;
  const patch = typeof metadata.recovery_patch === "string" ? metadata.recovery_patch : null;
  if (!patch) {
    return c.json({ error: "No recovery patch available" }, 404);
  }

  return c.text(patch, 200, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Disposition": `attachment; filename="${threadId}.patch"`,
  });
});

threadRoutes.post("/threads/:threadId/stream/events", requireSession, async (c) => {
  const { threadId } = c.req.param();

  let payload: Record<string, unknown>;
  try {
    payload = await c.req.json<Record<string, unknown>>();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  return streamSSE(c, async (stream) => {
    try {
      for await (const chunk of streamThreadEvents(threadId, payload)) {
        await stream.writeSSE({ data: chunk.trimEnd() });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Stream failed";
      await stream.writeSSE({ event: "error", data: JSON.stringify({ error: message }) });
    }
  });
});

threadRoutes.post("/threads/:threadId/messages", requireSession, async (c) => {
  const session = c.get("session");
  const { threadId } = c.req.param();

  const parsed = messageInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "Invalid message payload" }, 400);
  }

  const run = await dispatchAgentRun({
    threadId,
    source: "dashboard",
    input: { messages: [{ role: "user", content: parsed.data.message }] },
    config: { configurable: { github_login: session.sub, source: "dashboard" } },
    multitaskStrategy: "enqueue",
  });

  return c.json({ runId: run.run_id }, 202);
});

threadRoutes.post("/threads/:threadId/resolve", requireSession, async (c) => {
  const { threadId } = c.req.param();
  const thread = await getThread(threadId);
  if (!thread || typeof thread.thread_id !== "string") {
    return c.json({ error: "Thread not found" }, 404);
  }

  const resolved = !(thread.metadata as Record<string, unknown>).resolved;
  await updateThreadMetadata(threadId, { resolved });
  return c.json({ resolved });
});

threadRoutes.post("/threads/:threadId/cancel", requireSession, async (c) => {
  const { threadId } = c.req.param();
  const runs = await listRuns(threadId);
  const active = runs.filter((run) => run.status === "pending" || run.status === "running");

  for (const run of active) {
    await cancelRun(threadId, run.run_id);
  }

  return c.json({ cancelled: active.map((run) => run.run_id) });
});

threadRoutes.delete("/threads/:threadId", requireSession, async (c) => {
  const { threadId } = c.req.param();
  await deleteThread(threadId);
  return c.json({ ok: true });
});

threadRoutes.get("/threads/:threadId/state", requireSession, async (c) => {
  const { threadId } = c.req.param();
  return c.json(await getThreadState(threadId));
});

threadRoutes.post("/threads/:threadId/history", requireSession, async (c) => {
  const { threadId } = c.req.param();
  return c.json(await getThreadHistory(threadId));
});

threadRoutes.post("/threads/:threadId/runs/:runId/cancel", requireSession, async (c) => {
  const { threadId, runId } = c.req.param();
  await cancelRun(threadId, runId);
  return c.json({ ok: true });
});

threadRoutes.post("/threads/:threadId/commands", requireSession, async (c) => {
  const session = c.get("session");
  const { threadId } = c.req.param();

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json({ error: "Invalid command payload" }, 400);
  }

  const configurable =
    typeof body.configurable === "object" && body.configurable !== null
      ? (body.configurable as Record<string, unknown>)
      : {};
  const enriched = {
    ...body,
    configurable: { github_login: session.sub, source: "dashboard", ...configurable },
  };

  const response = await fetch(`${env.LANGGRAPH_URL}/threads/${threadId}/commands`, {
    method: "POST",
    body: JSON.stringify(enriched),
    headers: { "Content-Type": "application/json" },
  });

  return new Response(response.body, {
    status: response.status,
    headers: {
      "Content-Type": response.headers.get("content-type") ?? "application/json",
    },
  });
});
