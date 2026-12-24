import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  isReviewEnabled,
  addIssueCommentReaction,
  fetchIssueComments,
  fetchPr,
  findOpenPrsForBranch,
  dispatchAgentRun,
  ensureThread,
  getThread,
  updateThreadMetadata,
} = vi.hoisted(() => ({
  isReviewEnabled: vi.fn(),
  addIssueCommentReaction: vi.fn(),
  fetchIssueComments: vi.fn(),
  fetchPr: vi.fn(),
  findOpenPrsForBranch: vi.fn(),
  dispatchAgentRun: vi.fn(),
  ensureThread: vi.fn(),
  getThread: vi.fn(),
  updateThreadMetadata: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: { GITHUB_WEBHOOK_SECRET: "gh-secret" },
}));
vi.mock("../../src/db/queries/settings.js", () => ({ isReviewEnabled }));
vi.mock("../../src/services/github.js", () => ({
  addIssueCommentReaction,
  fetchIssueComments,
  fetchPr,
  findOpenPrsForBranch,
}));
vi.mock("../../src/services/langgraph.js", () => ({
  dispatchAgentRun,
  ensureThread,
  getThread,
  updateThreadMetadata,
}));

import {
  generateGithubIssueThreadId,
  generateGithubPrThreadId,
  generateReviewerThreadId,
} from "../../src/lib/thread-ids.js";
import { githubWebhookRoutes } from "../../src/routes/webhooks/github.js";

function sign(body: string): string {
  return `sha256=${createHmac("sha256", "gh-secret").update(body).digest("hex")}`;
}

function postEvent(event: string, payload: unknown, signature?: string) {
  const body = JSON.stringify(payload);
  return githubWebhookRoutes.request("/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-github-event": event,
      "x-hub-signature-256": signature ?? sign(body),
    },
    body,
  });
}

const repository = {
  name: "widgets",
  full_name: "acme/widgets",
  owner: { login: "acme" },
};

const repoConfig = { owner: "acme", name: "widgets", fullName: "acme/widgets" };

beforeEach(() => {
  vi.clearAllMocks();
  isReviewEnabled.mockResolvedValue(true);
  addIssueCommentReaction.mockResolvedValue(undefined);
  fetchIssueComments.mockResolvedValue([]);
  findOpenPrsForBranch.mockResolvedValue([]);
  ensureThread.mockResolvedValue(undefined);
  dispatchAgentRun.mockResolvedValue({ run_id: "r1" });
  getThread.mockResolvedValue(null);
  updateThreadMetadata.mockResolvedValue(undefined);
});

describe("POST /webhooks/github", () => {
  it("rejects invalid or missing signatures", async () => {
    const bad = await postEvent("push", { ref: "refs/heads/main" }, "sha256=deadbeef");
    expect(bad.status).toBe(401);

    const body = JSON.stringify({});
    const missing = await githubWebhookRoutes.request("/", {
      method: "POST",
      headers: { "x-github-event": "push" },
      body,
    });
    expect(missing.status).toBe(401);
  });

  it("ignores unknown event types", async () => {
    const res = await postEvent("star", { action: "created" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ignored" });
  });
});

describe("issue_comment", () => {
  const issuePayload = {
    action: "created",
    repository,
    issue: { number: 5, title: "Bug", body: "It crashes", user: { login: "alice" } },
    comment: { id: 100, body: "@open-swe fix it", user: { login: "bob" } },
  };

  it("dispatches an agent run for issue mentions", async () => {
    fetchIssueComments.mockResolvedValue([
      { id: 100, user: "bob", body: "@open-swe fix it" },
    ]);

    const res = await postEvent("issue_comment", issuePayload);

    expect(res.status).toBe(200);
    expect(addIssueCommentReaction).toHaveBeenCalledWith({
      owner: "acme",
      repo: "widgets",
      commentId: 100,
      content: "eyes",
    });
    const threadId = generateGithubIssueThreadId("acme/widgets#5");
    expect(ensureThread).toHaveBeenCalledWith(
      threadId,
      expect.objectContaining({
        source: "github",
        github_login: "bob",
        repo: "acme/widgets",
        github_issue: { number: 5, title: "Bug" },
      }),
    );
    expect(dispatchAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({
        threadId,
        source: "github",
        config: {
          configurable: {
            repo: repoConfig,
            source: "github",
            github_login: "bob",
            github_issue: { number: 5, title: "Bug" },
          },
        },
      }),
    );
    const prompt = dispatchAgentRun.mock.calls[0]![0].input.messages[0].content as string;
    expect(prompt).toContain("Issue acme/widgets#5: Bug");
    expect(prompt).toContain("fix it");
    expect(prompt).not.toMatch(/@open-swe/i);
  });

  it("ignores comments without a mention", async () => {
    const res = await postEvent("issue_comment", {
      ...issuePayload,
      comment: { id: 100, body: "just chatting", user: { login: "bob" } },
    });
    expect(res.status).toBe(200);
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });

  it("uses the PR branch thread for PR comments", async () => {
    fetchPr.mockResolvedValue({
      number: 5,
      title: "Fix crash",
      headRef: "fix/crash",
      baseRef: "main",
      headSha: "abc",
      draft: false,
      url: "https://github.com/acme/widgets/pull/5",
    });

    await postEvent("issue_comment", {
      ...issuePayload,
      issue: { ...issuePayload.issue, pull_request: { url: "https://api.github.com/..." } },
    });

    expect(fetchPr).toHaveBeenCalledWith("acme", "widgets", 5);
    const threadId = generateGithubPrThreadId("acme", "widgets", "fix/crash");
    expect(dispatchAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({
        threadId,
        config: {
          configurable: {
            repo: repoConfig,
            source: "github",
            github_login: "bob",
            pr: { number: 5, title: "Fix crash", headRef: "fix/crash" },
          },
        },
      }),
    );
  });
});

describe("pull_request", () => {
  const prPayload = (overrides: Record<string, unknown> = {}) => ({
    action: "opened",
    repository,
    pull_request: {
      number: 12,
      title: "Add feature",
      body: "Details",
      draft: false,
      html_url: "https://github.com/acme/widgets/pull/12",
      head: { ref: "feature/x", sha: "sha-1" },
      base: { ref: "main" },
      ...overrides,
    },
  });

  it("dispatches the reviewer for non-draft PRs when review is enabled", async () => {
    const res = await postEvent("pull_request", prPayload());

    expect(res.status).toBe(200);
    const threadId = generateReviewerThreadId("acme", "widgets", 12);
    expect(ensureThread).toHaveBeenCalledWith(
      threadId,
      expect.objectContaining({ source: "github", repo: "acme/widgets" }),
    );
    expect(dispatchAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({
        threadId,
        assistantId: "reviewer",
        source: "github",
        config: {
          configurable: {
            repo: repoConfig,
            pr_number: 12,
            head_sha: "sha-1",
            source: "github",
          },
        },
      }),
    );
  });

  it("skips draft PRs on opened", async () => {
    await postEvent("pull_request", prPayload({ draft: true }));
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });

  it("reviews draft PRs when marked ready_for_review", async () => {
    await postEvent("pull_request", {
      ...prPayload({ draft: true }),
      action: "ready_for_review",
    });
    expect(dispatchAgentRun).toHaveBeenCalledTimes(1);
  });

  it("skips repos with review disabled", async () => {
    isReviewEnabled.mockResolvedValue(false);
    await postEvent("pull_request", prPayload());
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });

  it("ignores closed PRs", async () => {
    await postEvent("pull_request", { ...prPayload(), action: "closed" });
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });
});

describe("push", () => {
  const pr = {
    number: 12,
    title: "Add feature",
    headRef: "feature/x",
    baseRef: "main",
    headSha: "sha-2",
    draft: false,
    url: "https://github.com/acme/widgets/pull/12",
  };

  it("re-reviews open PRs on branch push and records the sha", async () => {
    findOpenPrsForBranch.mockResolvedValue([pr]);

    const res = await postEvent("push", {
      repository,
      ref: "refs/heads/feature/x",
      after: "sha-2",
    });

    expect(res.status).toBe(200);
    expect(findOpenPrsForBranch).toHaveBeenCalledWith("acme", "widgets", "feature/x");
    const threadId = generateReviewerThreadId("acme", "widgets", 12);
    expect(dispatchAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({
        threadId,
        assistantId: "reviewer",
        config: {
          configurable: {
            repo: repoConfig,
            pr_number: 12,
            head_sha: "sha-2",
            source: "github",
          },
        },
      }),
    );
    expect(updateThreadMetadata).toHaveBeenCalledWith(threadId, {
      last_reviewed_sha: "sha-2",
    });
  });

  it("skips re-review when the sha was already reviewed", async () => {
    findOpenPrsForBranch.mockResolvedValue([pr]);
    getThread.mockResolvedValue({
      thread_id: "t",
      metadata: { last_reviewed_sha: "sha-2" },
    });

    await postEvent("push", {
      repository,
      ref: "refs/heads/feature/x",
      after: "sha-2",
    });

    expect(dispatchAgentRun).not.toHaveBeenCalled();
    expect(updateThreadMetadata).not.toHaveBeenCalled();
  });

  it("ignores pushes to branches without open PRs", async () => {
    findOpenPrsForBranch.mockResolvedValue([]);
    await postEvent("push", { repository, ref: "refs/heads/main", after: "sha-3" });
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });
});

describe("pull_request_review_comment", () => {
  it("dispatches PR thread runs for mentions with file context", async () => {
    const res = await postEvent("pull_request_review_comment", {
      action: "created",
      repository,
      pull_request: {
        number: 12,
        title: "Add feature",
        body: "Details",
        html_url: "https://github.com/acme/widgets/pull/12",
        head: { ref: "feature/x", sha: "sha-1" },
        base: { ref: "main" },
      },
      comment: {
        id: 55,
        body: "@openswe please fix this",
        user: { login: "bob" },
        path: "src/index.ts",
        line: 42,
      },
    });

    expect(res.status).toBe(200);
    const threadId = generateGithubPrThreadId("acme", "widgets", "feature/x");
    expect(dispatchAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({ threadId, source: "github" }),
    );
    const prompt = dispatchAgentRun.mock.calls[0]![0].input.messages[0].content as string;
    expect(prompt).toContain("Comment on src/index.ts:42");
    expect(prompt).toContain("please fix this");
  });
});

describe("issues", () => {
  it("dispatches for issue bodies mentioning the bot", async () => {
    const res = await postEvent("issues", {
      action: "opened",
      repository,
      issue: {
        number: 9,
        title: "New issue",
        body: "@open-swe take a look",
        user: { login: "alice" },
      },
    });

    expect(res.status).toBe(200);
    const threadId = generateGithubIssueThreadId("acme/widgets#9");
    expect(dispatchAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({
        threadId,
        source: "github",
        config: {
          configurable: {
            repo: repoConfig,
            source: "github",
            github_login: "alice",
            github_issue: { number: 9, title: "New issue" },
          },
        },
      }),
    );
  });

  it("ignores issues without a mention", async () => {
    await postEvent("issues", {
      action: "opened",
      repository,
      issue: { number: 9, title: "New issue", body: "no mention", user: { login: "alice" } },
    });
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });
});
