import { Hono } from "hono";
import { z } from "zod";
import {
  createReviewStyle,
  deleteReviewStyle,
  getReviewStyle,
  listReviewStyles,
  setReviewStyleStatus,
  updateReviewStyle,
} from "../../db/queries/styles.js";
import { generateAnalyzerThreadId } from "../../lib/thread-ids.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import {
  cancelRun,
  dispatchAgentRun,
  ensureThread,
  listRuns,
} from "../../services/langgraph.js";

export const reviewStyleRoutes = new Hono<AppEnv>();

const createSchema = z.object({
  customPrompt: z.string().nullable().optional(),
});

const updateSchema = z.object({
  customPrompt: z.string().nullable(),
});

function repoFromParams(owner: string, repo: string) {
  return { owner, name: repo, fullName: `${owner}/${repo}` };
}

reviewStyleRoutes.get("/review-styles", requireSession, async (c) => {
  return c.json(await listReviewStyles());
});

reviewStyleRoutes.post("/review-styles/:owner/:repo", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const fullName = `${owner}/${repo}`;

  const body = await c.req.json().catch(() => ({}));
  const parsed = createSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return c.json({ error: "Invalid review style payload", issues: parsed.error.issues }, 400);
  }

  const created = await createReviewStyle(fullName, parsed.data.customPrompt ?? null);
  if (!created) {
    return c.json({ error: "Review style already exists" }, 409);
  }
  return c.json(created, 201);
});

reviewStyleRoutes.get("/review-styles/:owner/:repo", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const style = await getReviewStyle(`${owner}/${repo}`);
  if (!style) {
    return c.json({ error: "Review style not found" }, 404);
  }
  return c.json(style);
});

reviewStyleRoutes.put("/review-styles/:owner/:repo", requireSession, async (c) => {
  const { owner, repo } = c.req.param();

  const body = await c.req.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid review style payload", issues: parsed.error.issues }, 400);
  }

  const updated = await updateReviewStyle(`${owner}/${repo}`, parsed.data);
  if (!updated) {
    return c.json({ error: "Review style not found" }, 404);
  }
  return c.json(updated);
});

reviewStyleRoutes.post("/review-styles/:owner/:repo/analyze", requireSession, async (c) => {
  const session = c.get("session");
  const { owner, repo } = c.req.param();
  const fullName = `${owner}/${repo}`;

  const existing = await getReviewStyle(fullName);
  if (!existing) {
    return c.json({ error: "Review style not found" }, 404);
  }

  const threadId = generateAnalyzerThreadId(fullName);
  await ensureThread(threadId, {
    source: "dashboard",
    github_login: session.sub,
    repo: fullName,
    repo_full_name: fullName,
  });

  await dispatchAgentRun({
    threadId,
    assistantId: "analyzer",
    source: "dashboard",
    input: {
      messages: [{ role: "user", content: `Analyze review style for ${fullName}` }],
    },
    config: {
      configurable: {
        repo: repoFromParams(owner, repo),
        source: "dashboard",
        github_login: session.sub,
      },
    },
  });

  const style = await setReviewStyleStatus(fullName, "running");
  return c.json(style ?? { ...existing, status: "running" }, 202);
});

reviewStyleRoutes.post("/review-styles/:owner/:repo/cancel", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const fullName = `${owner}/${repo}`;

  const existing = await getReviewStyle(fullName);
  if (!existing) {
    return c.json({ error: "Review style not found" }, 404);
  }

  const threadId = generateAnalyzerThreadId(fullName);
  const runs = await listRuns(threadId).catch(() => []);
  const active = runs.filter((run) => run.status === "pending" || run.status === "running");
  for (const run of active) {
    await cancelRun(threadId, run.run_id).catch(() => {});
  }

  const style = await setReviewStyleStatus(fullName, "pending");
  return c.json(style ?? { ...existing, status: "pending" });
});

reviewStyleRoutes.delete("/review-styles/:owner/:repo", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const deleted = await deleteReviewStyle(`${owner}/${repo}`);
  if (!deleted) {
    return c.json({ error: "Review style not found" }, 404);
  }
  return c.json({ ok: true });
});
