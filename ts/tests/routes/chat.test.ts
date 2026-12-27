import { beforeEach, describe, expect, it, vi } from "vitest";

const { searchThreads, getThreadState, getThread, deleteThread } = vi.hoisted(() => ({
  searchThreads: vi.fn(),
  getThreadState: vi.fn(),
  getThread: vi.fn(),
  deleteThread: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));
vi.mock("../../src/services/langgraph.js", () => ({
  searchThreads,
  getThreadState,
  getThread,
  deleteThread,
}));

import { chatRoutes } from "../../src/routes/dashboard/chat.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

function chatThread(id: string, updatedAt: string, title = "PR chat") {
  return {
    thread_id: id,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: updatedAt,
    status: "idle",
    values: {},
    interrupts: {},
    metadata: {
      repo_full_name: "acme/widgets",
      pr_number: 12,
      chat: true,
      title,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  deleteThread.mockResolvedValue(undefined);
});

describe("GET /reviews/:owner/:repo/:number/chat", () => {
  it("requires a session", async () => {
    const res = await chatRoutes.request("/reviews/acme/widgets/12/chat");
    expect(res.status).toBe(401);
  });

  it("returns empty messages when no chat exists", async () => {
    searchThreads.mockResolvedValue([]);
    const res = await chatRoutes.request("/reviews/acme/widgets/12/chat", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ threadId: null, messages: [] });
    expect(searchThreads).toHaveBeenCalledWith({
      repo_full_name: "acme/widgets",
      pr_number: 12,
      chat: true,
    });
  });

  it("returns messages from the most recently updated chat thread", async () => {
    searchThreads.mockResolvedValue([
      chatThread("older", "2026-01-01T00:00:00.000Z"),
      chatThread("newer", "2026-01-03T00:00:00.000Z"),
    ]);
    getThreadState.mockResolvedValue({
      values: { messages: [{ type: "human", content: "Why this change?" }] },
    });

    const res = await chatRoutes.request("/reviews/acme/widgets/12/chat", {
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(200);
    expect(getThreadState).toHaveBeenCalledWith("newer");
    expect(await res.json()).toEqual({
      threadId: "newer",
      messages: [{ type: "human", content: "Why this change?" }],
    });
  });

  it("validates the review number", async () => {
    const res = await chatRoutes.request("/reviews/acme/widgets/nope/chat", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(400);
  });
});

describe("GET /reviews/:owner/:repo/:number/chat/threads", () => {
  it("lists chat thread summaries", async () => {
    searchThreads.mockResolvedValue([
      chatThread("t1", "2026-01-01T00:00:00.000Z", "Question about tests"),
      chatThread("t2", "2026-01-02T00:00:00.000Z"),
    ]);

    const res = await chatRoutes.request("/reviews/acme/widgets/12/chat/threads", {
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([
      {
        id: "t1",
        title: "Question about tests",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "t2",
        title: "PR chat",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-02T00:00:00.000Z",
      },
    ]);
  });
});

describe("DELETE /reviews/:owner/:repo/:number/chat/threads/:id", () => {
  it("deletes a matching chat thread", async () => {
    getThread.mockResolvedValue(chatThread("t1", "2026-01-01T00:00:00.000Z"));

    const res = await chatRoutes.request("/reviews/acme/widgets/12/chat/threads/t1", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteThread).toHaveBeenCalledWith("t1");
  });

  it("returns 404 for missing threads", async () => {
    getThread.mockResolvedValue({ detail: "not found" });
    const res = await chatRoutes.request("/reviews/acme/widgets/12/chat/threads/missing", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(404);
    expect(deleteThread).not.toHaveBeenCalled();
  });

  it("returns 404 when the thread belongs to another PR or repo", async () => {
    getThread.mockResolvedValue({
      ...chatThread("t1", "2026-01-01T00:00:00.000Z"),
      metadata: { repo_full_name: "acme/other", pr_number: 99, chat: true },
    });
    const res = await chatRoutes.request("/reviews/acme/widgets/12/chat/threads/t1", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(404);
    expect(deleteThread).not.toHaveBeenCalled();
  });
});
