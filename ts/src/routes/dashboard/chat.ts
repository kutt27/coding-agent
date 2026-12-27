import { Hono } from "hono";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import {
  deleteThread,
  getThread,
  getThreadState,
  searchThreads,
} from "../../services/langgraph.js";

export const chatRoutes = new Hono<AppEnv>();

export interface ChatThreadSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

function parseNumber(value: string): number | null {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function buildChatThreadSummary(thread: {
  thread_id: string;
  created_at: string;
  updated_at: string;
  metadata?: Record<string, unknown> | null;
}): ChatThreadSummary {
  const metadata = thread.metadata ?? {};
  return {
    id: thread.thread_id,
    title: typeof metadata.title === "string" ? metadata.title : "PR chat",
    createdAt: thread.created_at,
    updatedAt: thread.updated_at,
  };
}

chatRoutes.get("/reviews/:owner/:repo/:number/chat", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const number = parseNumber(c.req.param("number"));
  if (!number) {
    return c.json({ error: "Invalid review number" }, 400);
  }

  const fullName = `${owner}/${repo}`;
  const threads = await searchThreads({
    repo_full_name: fullName,
    pr_number: number,
    chat: true,
  });

  const latest = [...threads].sort(
    (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at),
  )[0];
  if (!latest) {
    return c.json({ threadId: null, messages: [] });
  }

  const state = await getThreadState(latest.thread_id);
  const messages =
    state && typeof state === "object" && "values" in state
      ? ((state.values as Record<string, unknown>)?.messages ?? [])
      : [];
  return c.json({ threadId: latest.thread_id, messages });
});

chatRoutes.get("/reviews/:owner/:repo/:number/chat/threads", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const number = parseNumber(c.req.param("number"));
  if (!number) {
    return c.json({ error: "Invalid review number" }, 400);
  }

  const threads = await searchThreads({
    repo_full_name: `${owner}/${repo}`,
    pr_number: number,
    chat: true,
  });
  return c.json(threads.map(buildChatThreadSummary));
});

chatRoutes.delete("/reviews/:owner/:repo/:number/chat/threads/:id", requireSession, async (c) => {
  const { owner, repo, id } = c.req.param();
  const number = parseNumber(c.req.param("number"));
  if (!number) {
    return c.json({ error: "Invalid review number" }, 400);
  }

  const thread = await getThread(id);
  if (!thread || typeof thread.thread_id !== "string") {
    return c.json({ error: "Chat thread not found" }, 404);
  }
  const metadata = thread.metadata as Record<string, unknown>;
  if (metadata.pr_number !== number || metadata.repo_full_name !== `${owner}/${repo}`) {
    return c.json({ error: "Chat thread not found" }, 404);
  }

  await deleteThread(id);
  return c.json({ ok: true });
});
