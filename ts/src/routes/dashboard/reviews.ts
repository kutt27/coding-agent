import { Hono } from "hono";
import { z } from "zod";
import type { ReviewDetail } from "@open-swe/shared";
import {
  buildReviewSummary,
  getThreadFindings,
  getThreadReviewSummaryText,
} from "../../lib/review-summary.js";
import { generateReviewerThreadId } from "../../lib/thread-ids.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import {
  createPrReviewComment,
  fetchPrDiff,
  fetchPrReviewComments,
} from "../../services/github.js";
import {
  dispatchAgentRun,
  ensureThread,
  getThread,
  searchThreads,
} from "../../services/langgraph.js";

export const reviewRoutes = new Hono<AppEnv>();

const commentSchema = z.object({
  body: z.string().min(1),
  file: z.string().optional(),
  line: z.number().int().positive().optional(),
  commitId: z.string().optional(),
});

reviewRoutes.get("/reviews", requireSession, async (c) => {
  const threads = await searchThreads({});
  const summaries = threads
    .map((thread) => buildReviewSummary(thread))
    .filter((summary): summary is NonNullable<typeof summary> => summary !== null);
  return c.json(summaries);
});

reviewRoutes.get("/reviews/:owner/:repo/:number", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const number = Number(c.req.param("number"));
  if (!Number.isInteger(number) || number <= 0) {
    return c.json({ error: "Invalid review number" }, 400);
  }

  const threadId = generateReviewerThreadId(owner, repo, number);
  const thread = await getThread(threadId);
  const summary = thread ? buildReviewSummary(thread) : null;
  if (!summary) {
    return c.json({ error: "Review not found" }, 404);
  }

  const detail: ReviewDetail = {
    ...summary,
    findings: getThreadFindings(thread),
    summary: getThreadReviewSummaryText(thread),
  };
  return c.json(detail);
});

reviewRoutes.get("/reviews/:owner/:repo/:number/diff", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const number = Number(c.req.param("number"));
  if (!Number.isInteger(number) || number <= 0) {
    return c.json({ error: "Invalid review number" }, 400);
  }

  const diff = await fetchPrDiff(owner, repo, number);
  return c.text(diff, 200, { "Content-Type": "text/plain; charset=utf-8" });
});

reviewRoutes.post("/reviews/:owner/:repo/:number/re-review", requireSession, async (c) => {
  const session = c.get("session");
  const { owner, repo } = c.req.param();
  const number = Number(c.req.param("number"));
  if (!Number.isInteger(number) || number <= 0) {
    return c.json({ error: "Invalid review number" }, 400);
  }

  const fullName = `${owner}/${repo}`;
  const threadId = generateReviewerThreadId(owner, repo, number);
  const repoConfig = { owner, name: repo, fullName };

  await ensureThread(threadId, {
    source: "dashboard",
    github_login: session.sub,
    repo: fullName,
    repo_full_name: fullName,
    pr: { number },
  });

  await dispatchAgentRun({
    threadId,
    assistantId: "reviewer",
    source: "dashboard",
    input: {
      messages: [{ role: "user", content: `Re-review pull request #${number} in ${fullName}` }],
    },
    config: {
      configurable: {
        repo: repoConfig,
        pr_number: number,
        source: "dashboard",
        github_login: session.sub,
      },
    },
  });

  return c.json({ ok: true }, 202);
});

reviewRoutes.get("/reviews/:owner/:repo/:number/comments", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const number = Number(c.req.param("number"));
  if (!Number.isInteger(number) || number <= 0) {
    return c.json({ error: "Invalid review number" }, 400);
  }

  const comments = await fetchPrReviewComments(owner, repo, number);
  return c.json(comments);
});

reviewRoutes.post("/reviews/:owner/:repo/:number/comments", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const number = Number(c.req.param("number"));
  if (!Number.isInteger(number) || number <= 0) {
    return c.json({ error: "Invalid review number" }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = commentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid comment payload", issues: parsed.error.issues }, 400);
  }

  await createPrReviewComment({
    owner,
    repo,
    number,
    body: parsed.data.body,
    file: parsed.data.file,
    line: parsed.data.line,
    commitId: parsed.data.commitId,
  });
  return c.json({ ok: true }, 201);
});
