import { beforeEach, describe, expect, it, vi } from "vitest";

const { getThread, postSlackMessage, postLinearComment, postIssueComment } = vi.hoisted(() => ({
  getThread: vi.fn(),
  postSlackMessage: vi.fn(),
  postLinearComment: vi.fn(),
  postIssueComment: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: { RUN_COMPLETE_WEBHOOK_SECRET: "run-secret" },
}));
vi.mock("../../src/services/langgraph.js", () => ({ getThread }));
vi.mock("../../src/services/slack.js", () => ({ postSlackMessage }));
vi.mock("../../src/services/linear.js", () => ({ postLinearComment }));
vi.mock("../../src/services/github.js", () => ({ postIssueComment }));

import { completionWebhookRoutes } from "../../src/routes/webhooks/completion.js";

function postComplete(body: unknown, token = "run-secret") {
  return completionWebhookRoutes.request(`/?token=${token}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  getThread.mockResolvedValue({ thread_id: "t1", metadata: {} });
  postSlackMessage.mockResolvedValue(undefined);
  postLinearComment.mockResolvedValue(undefined);
  postIssueComment.mockResolvedValue(undefined);
});

describe("POST /webhooks/run-complete", () => {
  it("rejects missing or wrong tokens", async () => {
    const missing = await completionWebhookRoutes.request("/", {
      method: "POST",
      body: JSON.stringify({ status: "error", thread_id: "t1" }),
    });
    expect(missing.status).toBe(401);

    const wrong = await postComplete({ status: "error", thread_id: "t1" }, "nope");
    expect(wrong.status).toBe(401);
  });

  it("ignores non-failure statuses", async () => {
    const res = await postComplete({ status: "success", thread_id: "t1" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ignored" });
    expect(getThread).not.toHaveBeenCalled();
  });

  it("rejects payloads without thread_id", async () => {
    const res = await postComplete({ status: "error" });
    expect(res.status).toBe(400);
  });

  it("ignores unknown threads", async () => {
    getThread.mockResolvedValue({ detail: "not found" });
    const res = await postComplete({ status: "error", thread_id: "missing" });
    expect(await res.json()).toEqual({ status: "ignored" });
    expect(postSlackMessage).not.toHaveBeenCalled();
  });

  it("posts a failure reply to the originating Slack thread", async () => {
    getThread.mockResolvedValue({
      thread_id: "t1",
      metadata: {
        source: "slack",
        slack_thread: { channel_id: "C1", thread_ts: "123.456" },
      },
    });

    const res = await postComplete({ status: "error", thread_id: "t1", run_id: "r1" });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(postSlackMessage).toHaveBeenCalledWith({
      channel: "C1",
      threadTs: "123.456",
      text: expect.stringContaining("failed with an error"),
    });
  });

  it("mentions timeouts in the failure text", async () => {
    getThread.mockResolvedValue({
      thread_id: "t1",
      metadata: { source: "slack", slack_thread: { channel_id: "C1", thread_ts: "1" } },
    });
    await postComplete({ status: "timeout", thread_id: "t1" });
    expect(postSlackMessage).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining("timed out") }),
    );
  });

  it("posts a failure comment on the originating Linear issue", async () => {
    getThread.mockResolvedValue({
      thread_id: "t1",
      metadata: { source: "linear", linear_issue: { id: "issue-1" } },
    });
    await postComplete({ status: "error", thread_id: "t1" });
    expect(postLinearComment).toHaveBeenCalledWith(
      "issue-1",
      expect.stringContaining("failed with an error"),
    );
  });

  it("posts a failure comment on the originating GitHub PR or issue", async () => {
    getThread.mockResolvedValue({
      thread_id: "t1",
      metadata: {
        source: "github",
        repo_full_name: "acme/widgets",
        pr: { number: 12 },
      },
    });
    await postComplete({ status: "error", thread_id: "t1" });
    expect(postIssueComment).toHaveBeenCalledWith({
      owner: "acme",
      repo: "widgets",
      issueNumber: 12,
      body: expect.stringContaining("failed with an error"),
    });

    vi.clearAllMocks();
    getThread.mockResolvedValue({
      thread_id: "t1",
      metadata: {
        source: "github",
        repo: "acme/widgets",
        github_issue: { number: 9 },
      },
    });
    await postComplete({ status: "error", thread_id: "t1" });
    expect(postIssueComment).toHaveBeenCalledWith({
      owner: "acme",
      repo: "widgets",
      issueNumber: 9,
      body: expect.stringContaining("failed with an error"),
    });
  });

  it("does nothing for dashboard threads", async () => {
    getThread.mockResolvedValue({
      thread_id: "t1",
      metadata: { source: "dashboard" },
    });
    const res = await postComplete({ status: "error", thread_id: "t1" });
    expect(res.status).toBe(200);
    expect(postSlackMessage).not.toHaveBeenCalled();
    expect(postLinearComment).not.toHaveBeenCalled();
    expect(postIssueComment).not.toHaveBeenCalled();
  });
});
