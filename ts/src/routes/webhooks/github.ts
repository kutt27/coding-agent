import { Hono } from "hono";
import { Webhooks } from "@octokit/webhooks";
import { env } from "../../config/env.js";
import { isReviewEnabled } from "../../db/queries/settings.js";
import {
  buildGithubPrompt,
  extractCommentsSinceLastMention,
  stripGithubMention,
} from "../../lib/github-prompt.js";
import {
  generateGithubIssueThreadId,
  generateGithubPrThreadId,
  generateReviewerThreadId,
} from "../../lib/thread-ids.js";
import {
  addIssueCommentReaction,
  fetchIssueComments,
  fetchPr,
  findOpenPrsForBranch,
} from "../../services/github.js";
import {
  dispatchAgentRun,
  ensureThread,
  getThread,
  updateThreadMetadata,
} from "../../services/langgraph.js";

export const githubWebhookRoutes = new Hono();

const MENTION_RE = /@open[\s-]?swe\b/i;

let cachedWebhooks: Webhooks | null = null;

function getWebhooks(): Webhooks {
  if (!cachedWebhooks) {
    cachedWebhooks = new Webhooks({ secret: env.GITHUB_WEBHOOK_SECRET });
  }
  return cachedWebhooks;
}

interface RepoRef {
  owner: string;
  name: string;
  fullName: string;
}

interface GithubWebhookPayload {
  action?: string;
  repository?: { name?: string; full_name?: string; owner?: { login?: string } };
  issue?: {
    number?: number;
    title?: string;
    body?: string | null;
    user?: { login?: string };
    pull_request?: { url?: string };
  };
  comment?: {
    id?: number;
    body?: string;
    user?: { login?: string };
    path?: string;
    line?: number | null;
  };
  pull_request?: {
    number?: number;
    title?: string;
    body?: string | null;
    draft?: boolean;
    html_url?: string;
    user?: { login?: string };
    head?: { ref?: string; sha?: string };
    base?: { ref?: string };
  };
  ref?: string;
  after?: string;
}

function repoFromPayload(payload: GithubWebhookPayload): RepoRef | null {
  const owner = payload.repository?.owner?.login;
  const name = payload.repository?.name;
  if (!owner || !name) {
    return null;
  }
  return { owner, name, fullName: `${owner}/${name}` };
}

async function handleIssueComment(payload: GithubWebhookPayload): Promise<void> {
  if (payload.action !== "created") {
    return;
  }
  const commentBody = payload.comment?.body ?? "";
  if (!MENTION_RE.test(commentBody)) {
    return;
  }

  const repo = repoFromPayload(payload);
  const issue = payload.issue;
  const commentId = payload.comment?.id;
  const issueNumber = issue?.number;
  const author = payload.comment?.user?.login;
  if (!repo || !issue || !issueNumber || !commentId || !author) {
    return;
  }

  const isPr = Boolean(issue.pull_request);
  let threadId: string;
  let title = issue.title ?? "";
  let prRef: { number: number; title: string; headRef: string } | null = null;

  if (isPr) {
    const pr = await fetchPr(repo.owner, repo.name, issueNumber);
    title = pr.title;
    threadId = generateGithubPrThreadId(repo.owner, repo.name, pr.headRef);
    prRef = { number: pr.number, title: pr.title, headRef: pr.headRef };
  } else {
    threadId = generateGithubIssueThreadId(`${repo.fullName}#${issueNumber}`);
  }

  const allComments = await fetchIssueComments(repo.owner, repo.name, issueNumber).catch(() => []);
  const relevant = extractCommentsSinceLastMention(allComments, commentId);
  const prompt = buildGithubPrompt({
    kind: isPr ? "pr" : "issue",
    owner: repo.owner,
    repo: repo.name,
    number: issueNumber,
    title,
    body: issue.body,
    author: issue.user?.login,
    comments: relevant,
  });

  await addIssueCommentReaction({
    owner: repo.owner,
    repo: repo.name,
    commentId,
    content: "eyes",
  }).catch(() => {});

  await ensureThread(threadId, {
    source: "github",
    github_login: author,
    repo: repo.fullName,
    repo_full_name: repo.fullName,
    ...(prRef ? { pr: prRef } : { github_issue: { number: issueNumber, title } }),
  });

  await dispatchAgentRun({
    threadId,
    source: "github",
    input: { messages: [{ role: "user", content: prompt }] },
    config: {
      configurable: {
        repo,
        source: "github",
        github_login: author,
        ...(prRef ? { pr: prRef } : { github_issue: { number: issueNumber, title } }),
      },
    },
  });
}

async function handlePullRequest(payload: GithubWebhookPayload): Promise<void> {
  const action = payload.action;
  if (action !== "opened" && action !== "ready_for_review") {
    return;
  }

  const repo = repoFromPayload(payload);
  const pr = payload.pull_request;
  if (!repo || !pr?.number || !pr.head?.ref) {
    return;
  }
  if (pr.draft && action !== "ready_for_review") {
    return;
  }
  if (!(await isReviewEnabled(repo.fullName))) {
    return;
  }

  const threadId = generateReviewerThreadId(repo.owner, repo.name, pr.number);
  const prRef = {
    number: pr.number,
    title: pr.title ?? "",
    headRef: pr.head.ref,
    baseRef: pr.base?.ref ?? "",
    url: pr.html_url ?? "",
  };

  await ensureThread(threadId, {
    source: "github",
    repo: repo.fullName,
    repo_full_name: repo.fullName,
    pr: prRef,
    title: `Review PR #${pr.number}: ${pr.title ?? ""}`,
  });

  await dispatchAgentRun({
    threadId,
    assistantId: "reviewer",
    source: "github",
    input: {
      messages: [
        { role: "user", content: `Review pull request #${pr.number}: ${pr.title ?? ""}` },
      ],
    },
    config: {
      configurable: {
        repo,
        pr_number: pr.number,
        head_sha: pr.head.sha,
        source: "github",
      },
    },
  });
}

async function handlePush(payload: GithubWebhookPayload): Promise<void> {
  const repo = repoFromPayload(payload);
  const ref = payload.ref;
  const after = payload.after;
  if (!repo || !ref?.startsWith("refs/heads/") || !after) {
    return;
  }

  const branch = ref.slice("refs/heads/".length);
  const openPrs = await findOpenPrsForBranch(repo.owner, repo.name, branch).catch(() => []);
  if (openPrs.length === 0) {
    return;
  }
  if (!(await isReviewEnabled(repo.fullName))) {
    return;
  }

  for (const pr of openPrs) {
    const threadId = generateReviewerThreadId(repo.owner, repo.name, pr.number);
    const thread = await getThread(threadId).catch(() => null);
    const metadata =
      thread && typeof thread.thread_id === "string"
        ? (thread.metadata as Record<string, unknown>)
        : {};
    if (metadata.last_reviewed_sha === after) {
      continue;
    }

    await ensureThread(threadId, {
      source: "github",
      repo: repo.fullName,
      repo_full_name: repo.fullName,
      pr: {
        number: pr.number,
        title: pr.title,
        headRef: pr.headRef,
        baseRef: pr.baseRef,
        url: pr.url,
      },
      title: `Review PR #${pr.number}: ${pr.title}`,
    });

    await dispatchAgentRun({
      threadId,
      assistantId: "reviewer",
      source: "github",
      input: {
        messages: [{ role: "user", content: `Re-review pull request #${pr.number}: ${pr.title}` }],
      },
      config: {
        configurable: {
          repo,
          pr_number: pr.number,
          head_sha: after,
          source: "github",
        },
      },
    });

    await updateThreadMetadata(threadId, { last_reviewed_sha: after }).catch(() => {});
  }
}

async function handleReviewComment(payload: GithubWebhookPayload): Promise<void> {
  if (payload.action !== "created") {
    return;
  }
  const commentBody = payload.comment?.body ?? "";
  if (!MENTION_RE.test(commentBody)) {
    return;
  }

  const repo = repoFromPayload(payload);
  const pr = payload.pull_request;
  const author = payload.comment?.user?.login;
  if (!repo || !pr?.number || !pr.head?.ref || !author) {
    return;
  }

  const threadId = generateGithubPrThreadId(repo.owner, repo.name, pr.head.ref);
  const prRef = {
    number: pr.number,
    title: pr.title ?? "",
    headRef: pr.head.ref,
    baseRef: pr.base?.ref ?? "",
    url: pr.html_url ?? "",
  };

  const prompt = buildGithubPrompt({
    kind: "pr",
    owner: repo.owner,
    repo: repo.name,
    number: pr.number,
    title: pr.title ?? "",
    body: pr.body,
    author,
    comments: [
      {
        id: payload.comment?.id ?? 0,
        user: author,
        body: stripGithubMention(commentBody),
      },
    ],
    file: payload.comment?.path,
    line: payload.comment?.line,
  });

  await ensureThread(threadId, {
    source: "github",
    github_login: author,
    repo: repo.fullName,
    repo_full_name: repo.fullName,
    pr: prRef,
  });

  await dispatchAgentRun({
    threadId,
    source: "github",
    input: { messages: [{ role: "user", content: prompt }] },
    config: {
      configurable: {
        repo,
        source: "github",
        github_login: author,
        pr: prRef,
      },
    },
  });
}

async function handleIssues(payload: GithubWebhookPayload): Promise<void> {
  if (payload.action !== "opened" && payload.action !== "edited") {
    return;
  }
  const issue = payload.issue;
  const issueBody = issue?.body ?? "";
  if (!MENTION_RE.test(issueBody)) {
    return;
  }

  const repo = repoFromPayload(payload);
  const author = issue?.user?.login;
  const issueNumber = issue?.number;
  if (!repo || !issue || !issueNumber || !author) {
    return;
  }

  const threadId = generateGithubIssueThreadId(`${repo.fullName}#${issueNumber}`);
  const prompt = buildGithubPrompt({
    kind: "issue",
    owner: repo.owner,
    repo: repo.name,
    number: issueNumber,
    title: issue.title ?? "",
    body: issueBody,
    author,
  });

  await ensureThread(threadId, {
    source: "github",
    github_login: author,
    repo: repo.fullName,
    repo_full_name: repo.fullName,
    github_issue: { number: issueNumber, title: issue.title ?? "" },
  });

  await dispatchAgentRun({
    threadId,
    source: "github",
    input: { messages: [{ role: "user", content: prompt }] },
    config: {
      configurable: {
        repo,
        source: "github",
        github_login: author,
        github_issue: { number: issueNumber, title: issue.title ?? "" },
      },
    },
  });
}

githubWebhookRoutes.post("/", async (c) => {
  const body = await c.req.text();
  const signature = c.req.header("x-hub-signature-256");
  const eventType = c.req.header("x-github-event");

  let valid = false;
  if (signature) {
    try {
      valid = await getWebhooks().verify(body, signature);
    } catch {
      valid = false;
    }
  }
  if (!valid) {
    return c.json({ error: "Invalid signature" }, 401);
  }
  if (!eventType) {
    return c.json({ error: "Missing event type" }, 400);
  }

  let payload: GithubWebhookPayload;
  try {
    payload = JSON.parse(body);
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }

  switch (eventType) {
    case "issue_comment":
      await handleIssueComment(payload);
      break;
    case "pull_request":
      await handlePullRequest(payload);
      break;
    case "push":
      await handlePush(payload);
      break;
    case "pull_request_review_comment":
      await handleReviewComment(payload);
      break;
    case "issues":
      await handleIssues(payload);
      break;
    default:
      return c.json({ status: "ignored" });
  }

  return c.json({ ok: true });
});
