import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getMappingBySlackUser,
  getProfile,
  getThread,
  ensureThread,
  dispatchAgentRun,
  postSlackMessage,
  addSlackReaction,
  fetchSlackThreadMessages,
} = vi.hoisted(() => ({
  getMappingBySlackUser: vi.fn(),
  getProfile: vi.fn(),
  getThread: vi.fn(),
  ensureThread: vi.fn(),
  dispatchAgentRun: vi.fn(),
  postSlackMessage: vi.fn(),
  addSlackReaction: vi.fn(),
  fetchSlackThreadMessages: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: {
    SLACK_SIGNING_SECRET: "signing-secret",
    SLACK_BOT_USER_ID: "UBOT",
    SLACK_BOT_USERNAME: "openswe",
    DEFAULT_REPO_OWNER: "langchain-ai",
    DEFAULT_REPO_NAME: "open-swe",
  },
}));
vi.mock("../../src/db/queries/mappings.js", () => ({ getMappingBySlackUser }));
vi.mock("../../src/db/queries/profiles.js", () => ({ getProfile }));
vi.mock("../../src/services/langgraph.js", () => ({
  getThread,
  ensureThread,
  dispatchAgentRun,
}));
vi.mock("../../src/services/slack.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/services/slack.js")>();
  return {
    ...actual,
    postSlackMessage,
    addSlackReaction,
    fetchSlackThreadMessages,
  };
});

import { generateSlackThreadId } from "../../src/lib/thread-ids.js";
import { slackWebhookRoutes } from "../../src/routes/webhooks/slack.js";

function sign(body: string, timestamp = Math.floor(Date.now() / 1000)): Record<string, string> {
  const signature = `v0=${createHmac("sha256", "signing-secret")
    .update(`v0:${timestamp}:${body}`)
    .digest("hex")}`;
  return {
    "x-slack-signature": signature,
    "x-slack-request-timestamp": String(timestamp),
    "Content-Type": "application/json",
  };
}

function postEvent(payload: unknown) {
  const body = JSON.stringify(payload);
  return slackWebhookRoutes.request("/", {
    method: "POST",
    headers: sign(body),
    body,
  });
}

function mentionEvent(overrides: Record<string, unknown> = {}) {
  return {
    type: "event_callback",
    event: {
      type: "app_mention",
      channel: "C123",
      ts: "1700000000.000100",
      user: "U123",
      text: "<@UBOT> fix the failing tests",
      ...overrides,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  getThread.mockResolvedValue(null);
  getProfile.mockResolvedValue(null);
  fetchSlackThreadMessages.mockResolvedValue([]);
  postSlackMessage.mockResolvedValue(undefined);
  addSlackReaction.mockResolvedValue(undefined);
  ensureThread.mockResolvedValue(undefined);
  dispatchAgentRun.mockResolvedValue({ run_id: "r1" });
});

describe("POST /webhooks/slack", () => {
  it("rejects requests with an invalid signature", async () => {
    const body = JSON.stringify({ type: "url_verification", challenge: "abc" });
    const res = await slackWebhookRoutes.request("/", {
      method: "POST",
      headers: {
        "x-slack-signature": "v0=deadbeef",
        "x-slack-request-timestamp": String(Math.floor(Date.now() / 1000)),
      },
      body,
    });
    expect(res.status).toBe(401);
  });

  it("rejects requests without signature headers", async () => {
    const res = await slackWebhookRoutes.request("/", {
      method: "POST",
      body: JSON.stringify({ type: "url_verification", challenge: "abc" }),
    });
    expect(res.status).toBe(401);
  });

  it("answers url_verification challenges", async () => {
    const res = await postEvent({ type: "url_verification", challenge: "challenge-123" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ challenge: "challenge-123" });
  });

  it("prompts unlinked users to link their account", async () => {
    getMappingBySlackUser.mockResolvedValue(null);

    const res = await postEvent(mentionEvent());

    expect(res.status).toBe(200);
    expect(postSlackMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: "C123",
        threadTs: "1700000000.000100",
        text: expect.stringContaining("link your Slack account"),
      }),
    );
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });

  it("dispatches an agent run for linked users", async () => {
    getMappingBySlackUser.mockResolvedValue({ githubLogin: "alice", slackUserId: "U123" });
    getProfile.mockResolvedValue({ defaultRepo: "acme/widgets" });
    fetchSlackThreadMessages.mockResolvedValue([
      { user: "U123", text: "<@UBOT> fix the failing tests" },
    ]);

    const res = await postEvent(mentionEvent());

    expect(res.status).toBe(200);
    const threadId = generateSlackThreadId("C123", "1700000000.000100");

    expect(addSlackReaction).toHaveBeenCalledWith({
      channel: "C123",
      timestamp: "1700000000.000100",
      name: "eyes",
    });
    expect(ensureThread).toHaveBeenCalledWith(
      threadId,
      expect.objectContaining({
        source: "slack",
        github_login: "alice",
        repo: "acme/widgets",
        slack_thread: { channel_id: "C123", thread_ts: "1700000000.000100" },
      }),
    );
    expect(dispatchAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({
        threadId,
        source: "slack",
        input: {
          messages: [
            {
              role: "user",
              content: expect.stringContaining("fix the failing tests"),
            },
          ],
        },
        config: {
          configurable: {
            repo: { owner: "acme", name: "widgets", fullName: "acme/widgets" },
            slack_thread: { channel_id: "C123", thread_ts: "1700000000.000100" },
            source: "slack",
            github_login: "alice",
          },
        },
      }),
    );
    const prompt = dispatchAgentRun.mock.calls[0]![0].input.messages[0].content as string;
    expect(prompt).not.toContain("<@UBOT>");
    expect(prompt).toContain("Slack thread context:");
  });

  it("prefers repo from existing thread metadata over the profile", async () => {
    getMappingBySlackUser.mockResolvedValue({ githubLogin: "alice", slackUserId: "U123" });
    getThread.mockResolvedValue({
      thread_id: "t",
      metadata: { repo_full_name: "thread-org/thread-repo" },
    });
    getProfile.mockResolvedValue({ defaultRepo: "acme/widgets" });

    await postEvent(mentionEvent());

    const config = dispatchAgentRun.mock.calls[0]![0].config.configurable;
    expect(config.repo).toEqual({
      owner: "thread-org",
      name: "thread-repo",
      fullName: "thread-org/thread-repo",
    });
  });

  it("falls back to env default repo when nothing else is configured", async () => {
    getMappingBySlackUser.mockResolvedValue({ githubLogin: "alice", slackUserId: "U123" });

    await postEvent(mentionEvent());

    const config = dispatchAgentRun.mock.calls[0]![0].config.configurable;
    expect(config.repo).toEqual({
      owner: "langchain-ai",
      name: "open-swe",
      fullName: "langchain-ai/open-swe",
    });
  });

  it("ignores bot messages and non-mention events", async () => {
    await postEvent(mentionEvent({ bot_id: "B1" }));
    await postEvent(mentionEvent({ user: "UBOT" }));
    await postEvent({ type: "event_callback", event: { type: "message", text: "hi" } });

    expect(dispatchAgentRun).not.toHaveBeenCalled();
    expect(postSlackMessage).not.toHaveBeenCalled();
  });
});

describe("POST /webhooks/slack/interactivity", () => {
  function postInteraction(payload: unknown) {
    const body = `payload=${encodeURIComponent(JSON.stringify(payload))}`;
    return slackWebhookRoutes.request("/interactivity", {
      method: "POST",
      headers: {
        ...sign(body),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
  }

  it("rejects invalid signatures", async () => {
    const res = await slackWebhookRoutes.request("/interactivity", {
      method: "POST",
      headers: { "x-slack-signature": "v0=bad", "x-slack-request-timestamp": "1" },
      body: "payload=%7B%7D",
    });
    expect(res.status).toBe(401);
  });

  it("dispatches a follow-up run for option selection", async () => {
    getMappingBySlackUser.mockResolvedValue({ githubLogin: "alice", slackUserId: "U123" });

    const res = await postInteraction({
      type: "block_actions",
      user: { id: "U123" },
      channel: { id: "C123" },
      message: { ts: "1700000000.000100", thread_ts: "1700000000.000100" },
      actions: [
        { action_id: "open_swe_option_select", selected_option: { value: "Use option B" } },
      ],
    });

    expect(res.status).toBe(200);
    expect(dispatchAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({
        threadId: generateSlackThreadId("C123", "1700000000.000100"),
        source: "slack",
        input: { messages: [{ role: "user", content: "Use option B" }] },
        multitaskStrategy: "enqueue",
      }),
    );
  });

  it("ignores unrelated actions", async () => {
    const res = await postInteraction({
      type: "block_actions",
      user: { id: "U123" },
      channel: { id: "C123" },
      message: { ts: "1" },
      actions: [{ action_id: "something_else" }],
    });
    expect(res.status).toBe(200);
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });
});
