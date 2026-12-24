import { Hono } from "hono";
import { buildThreadSummary } from "../../lib/thread-summary.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import { getThread, getThreadState, searchThreads } from "../../services/langgraph.js";

export const threadRoutes = new Hono<AppEnv>();

threadRoutes.get("/threads", requireSession, async (c) => {
  const session = c.get("session");
  const threads = await searchThreads({ github_login: session.sub });
  return c.json(threads.map((thread) => buildThreadSummary(thread, session.sub)));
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
