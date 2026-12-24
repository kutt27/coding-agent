import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { env } from "../../config/env.js";
import { parseRepoFullName } from "../../lib/repo.js";
import { postIssueComment } from "../../services/github.js";
import { getThread } from "../../services/langgraph.js";
import { postLinearComment } from "../../services/linear.js";
import { postSlackMessage } from "../../services/slack.js";

export const completionWebhookRoutes = new Hono();

type FailureStatus = "error" | "timeout";

function tokenMatches(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) {
    return false;
  }
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function failureText(status: FailureStatus): string {
  return status === "timeout"
    ? "The Open SWE run timed out before finishing. Please try again or check the dashboard for details."
    : "The Open SWE run failed with an error. Please try again or check the dashboard for details.";
}

async function postFailureReply(
  metadata: Record<string, unknown>,
  status: FailureStatus,
): Promise<void> {
  const text = failureText(status);
  const source = metadata.source;

  if (source === "slack") {
    const slackThread = metadata.slack_thread as
      | { channel_id?: string; thread_ts?: string }
      | undefined;
    if (slackThread?.channel_id && slackThread.thread_ts) {
      await postSlackMessage({
        channel: slackThread.channel_id,
        threadTs: slackThread.thread_ts,
        text,
      });
    }
    return;
  }

  if (source === "linear") {
    const linearIssue = metadata.linear_issue as { id?: string } | undefined;
    if (linearIssue?.id) {
      await postLinearComment(linearIssue.id, text);
    }
    return;
  }

  if (source === "github") {
    const repoFullName = (metadata.repo_full_name ?? metadata.repo) as string | undefined;
    const repo = repoFullName ? parseRepoFullName(repoFullName) : null;
    const pr = metadata.pr as { number?: number } | undefined;
    const issue = metadata.github_issue as { number?: number } | undefined;
    const number = pr?.number ?? issue?.number;
    if (repo && number) {
      await postIssueComment({
        owner: repo.owner,
        repo: repo.name,
        issueNumber: number,
        body: text,
      });
    }
  }
}

completionWebhookRoutes.post("/", async (c) => {
  if (!tokenMatches(c.req.query("token"), env.RUN_COMPLETE_WEBHOOK_SECRET)) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json({ error: "Invalid JSON" }, 400);
  }

  const { status, thread_id } = body as {
    status?: string;
    thread_id?: string;
    run_id?: string;
  };

  if (status !== "error" && status !== "timeout") {
    return c.json({ status: "ignored" });
  }
  if (!thread_id) {
    return c.json({ error: "Missing thread_id" }, 400);
  }

  const thread = await getThread(thread_id).catch(() => null);
  if (!thread || typeof thread.thread_id !== "string") {
    return c.json({ status: "ignored" });
  }

  await postFailureReply(thread.metadata as Record<string, unknown>, status);
  return c.json({ status: "ok" });
});
