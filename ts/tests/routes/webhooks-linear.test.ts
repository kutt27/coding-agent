import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getMappingByEmail,
  getProfile,
  ensureThread,
  dispatchAgentRun,
  fetchLinearIssue,
  reactToLinearComment,
  postLinearComment,
} = vi.hoisted(() => ({
  getMappingByEmail: vi.fn(),
  getProfile: vi.fn(),
  ensureThread: vi.fn(),
  dispatchAgentRun: vi.fn(),
  fetchLinearIssue: vi.fn(),
  reactToLinearComment: vi.fn(),
  postLinearComment: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: {
    LINEAR_WEBHOOK_SECRET: "linear-secret",
    LINEAR_API_KEY: "lin_api_key",
    DEFAULT_REPO_OWNER: "langchain-ai",
    DEFAULT_REPO_NAME: "open-swe",
  },
}));
vi.mock("../../src/db/queries/mappings.js", () => ({ getMappingByEmail }));
vi.mock("../../src/db/queries/profiles.js", () => ({ getProfile }));
vi.mock("../../src/services/langgraph.js", () => ({ ensureThread, dispatchAgentRun }));
vi.mock("../../src/services/linear.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/services/linear.js")>();
  return {
    ...actual,
    fetchLinearIssue,
    reactToLinearComment,
    postLinearComment,
  };
});

import { generateLinearThreadId } from "../../src/lib/thread-ids.js";
import { linearWebhookRoutes } from "../../src/routes/webhooks/linear.js";

function sign(body: string): string {
  return createHmac("sha256", "linear-secret").update(body).digest("hex");
}

function postWebhook(payload: unknown, signature?: string) {
  const body = JSON.stringify(payload);
  return linearWebhookRoutes.request("/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(signature === undefined ? { "linear-signature": sign(body) } : { "linear-signature": signature }),
    },
    body,
  });
}

function commentPayload(overrides: Record<string, unknown> = {}) {
  return {
    action: "create",
    type: "Comment",
    data: {
      id: "comment-1",
      body: "@openswe fix the bug",
      issue: { id: "issue-1" },
      user: { id: "u1", name: "Alice", email: "alice@example.com" },
      ...overrides,
    },
  };
}

const issue = {
  id: "issue-1",
  identifier: "ENG-42",
  title: "Fix the bug",
  description: "The widget crashes on load.",
  url: "https://linear.app/acme/issue/ENG-42",
};

beforeEach(() => {
  vi.clearAllMocks();
  getMappingByEmail.mockResolvedValue({ githubLogin: "alice", workEmail: "alice@example.com" });
  getProfile.mockResolvedValue(null);
  fetchLinearIssue.mockResolvedValue(issue);
  reactToLinearComment.mockResolvedValue(undefined);
  postLinearComment.mockResolvedValue(undefined);
  ensureThread.mockResolvedValue(undefined);
  dispatchAgentRun.mockResolvedValue({ run_id: "r1" });
});

describe("POST /webhooks/linear", () => {
  it("rejects invalid or missing signatures", async () => {
    const bad = await postWebhook(commentPayload(), "deadbeef");
    expect(bad.status).toBe(401);

    const body = JSON.stringify(commentPayload());
    const missing = await linearWebhookRoutes.request("/", {
      method: "POST",
      body,
    });
    expect(missing.status).toBe(401);
  });

  it("ignores non-comment and non-create events", async () => {
    const res = await postWebhook({ action: "update", type: "Comment", data: {} });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ignored" });

    const res2 = await postWebhook({ action: "create", type: "Issue", data: {} });
    expect(await res2.json()).toEqual({ status: "ignored" });
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });

  it("ignores comments without the @openswe mention", async () => {
    const res = await postWebhook(commentPayload({ body: "just a normal comment" }));
    expect(await res.json()).toEqual({ status: "ignored" });
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });

  it("asks unlinked users to link their account", async () => {
    getMappingByEmail.mockResolvedValue(null);

    const res = await postWebhook(commentPayload());

    expect(res.status).toBe(200);
    expect(postLinearComment).toHaveBeenCalledWith(
      "issue-1",
      expect.stringContaining("link your account"),
    );
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });

  it("reacts, ensures the thread, and dispatches the agent", async () => {
    const res = await postWebhook(commentPayload());

    expect(res.status).toBe(200);
    expect(getMappingByEmail).toHaveBeenCalledWith("alice@example.com");
    expect(fetchLinearIssue).toHaveBeenCalledWith("issue-1");
    expect(reactToLinearComment).toHaveBeenCalledWith("comment-1", "eyes");

    const threadId = generateLinearThreadId("issue-1");
    expect(ensureThread).toHaveBeenCalledWith(
      threadId,
      expect.objectContaining({
        source: "linear",
        github_login: "alice",
        linear_issue: { id: "issue-1", identifier: "ENG-42", title: "Fix the bug" },
        repo: "langchain-ai/open-swe",
      }),
    );
    expect(dispatchAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({
        threadId,
        source: "linear",
        config: {
          configurable: {
            repo: { owner: "langchain-ai", name: "open-swe", fullName: "langchain-ai/open-swe" },
            linear_issue: { id: "issue-1", identifier: "ENG-42", title: "Fix the bug" },
            source: "linear",
            github_login: "alice",
          },
        },
      }),
    );

    const prompt = dispatchAgentRun.mock.calls[0]![0].input.messages[0].content as string;
    expect(prompt).toContain("ENG-42: Fix the bug");
    expect(prompt).toContain("The widget crashes on load.");
    expect(prompt).toContain("fix the bug");
    expect(prompt).not.toMatch(/@openswe/i);
  });

  it("resolves repo from the comment body first", async () => {
    await postWebhook(commentPayload({ body: "@openswe work on acme/widgets please" }));
    const config = dispatchAgentRun.mock.calls[0]![0].config.configurable;
    expect(config.repo).toEqual({ owner: "acme", name: "widgets", fullName: "acme/widgets" });
  });

  it("falls back to the issue description, then profile, then env", async () => {
    fetchLinearIssue.mockResolvedValue({
      ...issue,
      description: "Repo: acme/from-desc",
    });
    await postWebhook(commentPayload());
    expect(dispatchAgentRun.mock.calls[0]![0].config.configurable.repo.fullName).toBe(
      "acme/from-desc",
    );

    vi.clearAllMocks();
    getMappingByEmail.mockResolvedValue({ githubLogin: "alice", workEmail: "alice@example.com" });
    fetchLinearIssue.mockResolvedValue({ ...issue, description: "No repo here" });
    getProfile.mockResolvedValue({ defaultRepo: "acme/from-profile" });
    await postWebhook(commentPayload());
    expect(dispatchAgentRun.mock.calls[0]![0].config.configurable.repo.fullName).toBe(
      "acme/from-profile",
    );

    vi.clearAllMocks();
    getMappingByEmail.mockResolvedValue({ githubLogin: "alice", workEmail: "alice@example.com" });
    fetchLinearIssue.mockResolvedValue({ ...issue, description: "No repo here" });
    getProfile.mockResolvedValue(null);
    await postWebhook(commentPayload());
    expect(dispatchAgentRun.mock.calls[0]![0].config.configurable.repo.fullName).toBe(
      "langchain-ai/open-swe",
    );
  });
});
