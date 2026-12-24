import { createHmac, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { env } from "../../config/env.js";
import { getMappingByEmail } from "../../db/queries/mappings.js";
import { getProfile } from "../../db/queries/profiles.js";
import { parseRepoFullName, type RepoConfig } from "../../lib/repo.js";
import { generateLinearThreadId } from "../../lib/thread-ids.js";
import { dispatchAgentRun, ensureThread } from "../../services/langgraph.js";
import {
  buildLinearPrompt,
  fetchLinearIssue,
  postLinearComment,
  reactToLinearComment,
  type LinearIssueInfo,
} from "../../services/linear.js";

export const linearWebhookRoutes = new Hono();

interface LinearCommentPayload {
  action?: string;
  type?: string;
  data?: {
    id?: string;
    body?: string;
    issue?: { id?: string };
    user?: { id?: string; name?: string; email?: string };
  };
}

function verifyLinearSignature(body: string, signature: string | undefined): boolean {
  if (!signature) {
    return false;
  }
  const expected = createHmac("sha256", env.LINEAR_WEBHOOK_SECRET).update(body).digest("hex");
  const left = Buffer.from(expected);
  const right = Buffer.from(signature);
  return left.length === right.length && timingSafeEqual(left, right);
}

function extractRepoFromText(text: string | null | undefined): RepoConfig | null {
  if (!text) {
    return null;
  }
  const match = text.match(/\b([\w.-]+\/[\w.-]+)\b/);
  return match ? parseRepoFullName(match[1]!) : null;
}

async function resolveLinearRepoConfig(
  issue: LinearIssueInfo,
  commentBody: string,
  githubLogin: string,
): Promise<RepoConfig | null> {
  const fromComment = extractRepoFromText(commentBody);
  if (fromComment) {
    return fromComment;
  }

  const fromDescription = extractRepoFromText(issue.description);
  if (fromDescription) {
    return fromDescription;
  }

  const profile = await getProfile(githubLogin).catch(() => null);
  if (profile?.defaultRepo) {
    const parsed = parseRepoFullName(profile.defaultRepo);
    if (parsed) {
      return parsed;
    }
  }

  if (env.DEFAULT_REPO_NAME) {
    return parseRepoFullName(`${env.DEFAULT_REPO_OWNER}/${env.DEFAULT_REPO_NAME}`);
  }
  return null;
}

linearWebhookRoutes.post("/", async (c) => {
  const body = await c.req.text();
  if (!verifyLinearSignature(body, c.req.header("linear-signature"))) {
    return c.json({ error: "Invalid signature" }, 401);
  }

  let payload: LinearCommentPayload;
  try {
    payload = JSON.parse(body);
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }

  if (payload.type !== "Comment" || payload.action !== "create") {
    return c.json({ status: "ignored" });
  }

  const data = payload.data;
  const issueId = data?.issue?.id;
  const commentId = data?.id;
  const commentBody = data?.body ?? "";
  if (!issueId || !commentId || !/@openswe\b/i.test(commentBody)) {
    return c.json({ status: "ignored" });
  }

  const email = data?.user?.email;
  const mapping = email ? await getMappingByEmail(email) : null;
  if (!mapping) {
    await postLinearComment(
      issueId,
      "I couldn't find a linked GitHub account for your Linear email. Sign in to the Open SWE dashboard and link your account, then mention @openswe again.",
    ).catch(() => {});
    return c.json({ ok: true });
  }

  const githubLogin = mapping.githubLogin;
  const issue = await fetchLinearIssue(issueId);
  const repo = await resolveLinearRepoConfig(issue, commentBody, githubLogin);
  const prompt = buildLinearPrompt(issue, commentBody);
  const threadId = generateLinearThreadId(issue.id);

  await reactToLinearComment(commentId, "eyes").catch(() => {});

  const linearIssueRef = {
    id: issue.id,
    identifier: issue.identifier,
    title: issue.title,
  };

  await ensureThread(threadId, {
    source: "linear",
    github_login: githubLogin,
    linear_issue: linearIssueRef,
    ...(repo ? { repo: repo.fullName, repo_full_name: repo.fullName } : {}),
  });

  await dispatchAgentRun({
    threadId,
    source: "linear",
    input: { messages: [{ role: "user", content: prompt }] },
    config: {
      configurable: {
        repo,
        linear_issue: linearIssueRef,
        source: "linear",
        github_login: githubLogin,
      },
    },
  });

  return c.json({ ok: true });
});
