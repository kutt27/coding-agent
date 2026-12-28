import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  searchThreads,
  getThread,
  getThreadState,
  getThreadHistory,
  streamThreadEvents,
  dispatchAgentRun,
  updateThreadMetadata,
  listRuns,
  cancelRun,
  deleteThread,
  fetchPrDiff,
} = vi.hoisted(() => ({
  searchThreads: vi.fn(),
  getThread: vi.fn(),
  getThreadState: vi.fn(),
  getThreadHistory: vi.fn(),
  streamThreadEvents: vi.fn(),
  dispatchAgentRun: vi.fn(),
  updateThreadMetadata: vi.fn(),
  listRuns: vi.fn(),
  cancelRun: vi.fn(),
  deleteThread: vi.fn(),
  fetchPrDiff: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: {
    DASHBOARD_JWT_SECRET: "test-jwt-secret",
    LANGGRAPH_URL: "http://langgraph:2024",
  },
}));
vi.mock("../../src/services/langgraph.js", () => ({
  searchThreads,
  getThread,
  getThreadState,
  getThreadHistory,
  streamThreadEvents,
  dispatchAgentRun,
  updateThreadMetadata,
  listRuns,
  cancelRun,
  deleteThread,
}));
vi.mock("../../src/services/github.js", () => ({ fetchPrDiff }));

import { threadRoutes } from "../../src/routes/dashboard/threads.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

function makeThread(id: string, metadata: Record<string, unknown> = {}) {
  return {
    thread_id: id,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-02T00:00:00.000Z",
    metadata,
    status: "idle",
    values: {},
    interrupts: {},
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /threads", () => {
  it("requires a session", async () => {
    const res = await threadRoutes.request("/threads");
    expect(res.status).toBe(401);
  });

  it("lists threads for the session user", async () => {
    searchThreads.mockResolvedValue([
      makeThread("t1", { title: "First", github_login: "alice", source: "slack" }),
      makeThread("t2", { title: "Second", github_login: "bob", source: "github" }),
    ]);

    const res = await threadRoutes.request("/threads", {
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(200);
    expect(searchThreads).toHaveBeenCalledWith({ github_login: "alice" });
    const body = await res.json();
    expect(body).toHaveLength(2);
    expect(body[0]).toMatchObject({ id: "t1", title: "First", isOwner: true, source: "slack" });
    expect(body[1]).toMatchObject({ id: "t2", title: "Second", isOwner: false, source: "github" });
  });

  it("returns an empty list when there are no threads", async () => {
    searchThreads.mockResolvedValue([]);
    const res = await threadRoutes.request("/threads", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });
});

describe("GET /threads/:threadId", () => {
  it("requires a session", async () => {
    const res = await threadRoutes.request("/threads/t1");
    expect(res.status).toBe(401);
  });

  it("returns the summary with thread state", async () => {
    getThread.mockResolvedValue(makeThread("t1", { title: "Detail", github_login: "alice" }));
    getThreadState.mockResolvedValue({ values: { messages: ["hi"] } });

    const res = await threadRoutes.request("/threads/t1", {
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(200);
    expect(getThread).toHaveBeenCalledWith("t1");
    expect(getThreadState).toHaveBeenCalledWith("t1");
    const body = await res.json();
    expect(body).toMatchObject({
      id: "t1",
      title: "Detail",
      isOwner: true,
      state: { values: { messages: ["hi"] } },
    });
  });

  it("returns 404 when the SDK returns an error body instead of a thread", async () => {
    getThread.mockResolvedValue({ detail: "Thread not found" });

    const res = await threadRoutes.request("/threads/missing", {
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Thread not found" });
    expect(getThreadState).not.toHaveBeenCalled();
  });

  it("returns 404 when the SDK returns null", async () => {
    getThread.mockResolvedValue(null);
    const res = await threadRoutes.request("/threads/missing", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(404);
  });
});

describe("POST /threads/:threadId/stream/events", () => {
  it("requires a session", async () => {
    const res = await threadRoutes.request("/threads/t1/stream/events", {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(401);
  });

  it("rejects invalid JSON bodies", async () => {
    const res = await threadRoutes.request("/threads/t1/stream/events", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: "not-json",
    });
    expect(res.status).toBe(400);
    expect(streamThreadEvents).not.toHaveBeenCalled();
  });

  it("streams SDK chunks as SSE data frames", async () => {
    async function* fakeStream() {
      yield '{"event":"values","data":{"messages":[]}}\n';
      yield '{"event":"updates","data":{}}\n';
    }
    streamThreadEvents.mockReturnValue(fakeStream());

    const res = await threadRoutes.request("/threads/t1/stream/events", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ input: { messages: [{ role: "user", content: "hi" }] } }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(streamThreadEvents).toHaveBeenCalledWith("t1", {
      input: { messages: [{ role: "user", content: "hi" }] },
    });

    const text = await res.text();
    expect(text).toContain('data: {"event":"values","data":{"messages":[]}}');
    expect(text).toContain('data: {"event":"updates","data":{}}');
  });

  it("emits an error event when the stream fails", async () => {
    async function* failingStream() {
      yield '{"event":"values"}\n';
      throw new Error("langgraph down");
    }
    streamThreadEvents.mockReturnValue(failingStream());

    const res = await threadRoutes.request("/threads/t1/stream/events", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('data: {"event":"values"}');
    expect(text).toContain("event: error");
    expect(text).toContain('{"error":"langgraph down"}');
  });
});

describe("POST /threads/:threadId/messages", () => {
  it("requires a session", async () => {
    const res = await threadRoutes.request("/threads/t1/messages", {
      method: "POST",
      body: JSON.stringify({ message: "hi" }),
    });
    expect(res.status).toBe(401);
  });

  it("rejects invalid payloads", async () => {
    const res = await threadRoutes.request("/threads/t1/messages", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ message: "" }),
    });
    expect(res.status).toBe(400);
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });

  it("enqueues a dashboard run for the message", async () => {
    dispatchAgentRun.mockResolvedValue({ run_id: "run-9" });

    const res = await threadRoutes.request("/threads/t1/messages", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ message: "fix the tests" }),
    });

    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ runId: "run-9" });
    expect(dispatchAgentRun).toHaveBeenCalledWith({
      threadId: "t1",
      source: "dashboard",
      input: { messages: [{ role: "user", content: "fix the tests" }] },
      config: { configurable: { github_login: "alice", source: "dashboard" } },
      multitaskStrategy: "enqueue",
    });
  });
});

describe("POST /threads/:threadId/resolve", () => {
  it("toggles resolved metadata", async () => {
    getThread.mockResolvedValue(makeThread("t1", { resolved: false }));
    const res = await threadRoutes.request("/threads/t1/resolve", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ resolved: true });
    expect(updateThreadMetadata).toHaveBeenCalledWith("t1", { resolved: true });
  });

  it("unresolves an already resolved thread", async () => {
    getThread.mockResolvedValue(makeThread("t1", { resolved: true }));
    const res = await threadRoutes.request("/threads/t1/resolve", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(await res.json()).toEqual({ resolved: false });
  });

  it("returns 404 for missing threads", async () => {
    getThread.mockResolvedValue({ detail: "not found" });
    const res = await threadRoutes.request("/threads/missing/resolve", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(404);
  });
});

describe("POST /threads/:threadId/cancel", () => {
  it("cancels only pending and running runs", async () => {
    listRuns.mockResolvedValue([
      { run_id: "r1", status: "running" },
      { run_id: "r2", status: "success" },
      { run_id: "r3", status: "pending" },
      { run_id: "r4", status: "error" },
    ]);

    const res = await threadRoutes.request("/threads/t1/cancel", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ cancelled: ["r1", "r3"] });
    expect(cancelRun).toHaveBeenCalledTimes(2);
    expect(cancelRun).toHaveBeenCalledWith("t1", "r1");
    expect(cancelRun).toHaveBeenCalledWith("t1", "r3");
  });
});

describe("DELETE /threads/:threadId", () => {
  it("deletes the thread", async () => {
    const res = await threadRoutes.request("/threads/t1", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteThread).toHaveBeenCalledWith("t1");
  });
});

describe("GET /threads/:threadId/state", () => {
  it("returns thread state", async () => {
    getThreadState.mockResolvedValue({ values: { messages: [] } });
    const res = await threadRoutes.request("/threads/t1/state", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ values: { messages: [] } });
  });
});

describe("POST /threads/:threadId/history", () => {
  it("returns checkpoint history", async () => {
    getThreadHistory.mockResolvedValue([{ checkpoint_id: "c1" }]);
    const res = await threadRoutes.request("/threads/t1/history", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ checkpoint_id: "c1" }]);
  });
});

describe("POST /threads/:threadId/runs/:runId/cancel", () => {
  it("cancels the specific run", async () => {
    const res = await threadRoutes.request("/threads/t1/runs/r9/cancel", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(cancelRun).toHaveBeenCalledWith("t1", "r9");
  });
});

describe("POST /threads/:threadId/commands", () => {
  it("rejects invalid payloads", async () => {
    const res = await threadRoutes.request("/threads/t1/commands", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify(["not", "an", "object"]),
    });
    expect(res.status).toBe(400);
  });

  it("enriches configurable and proxies to LangGraph", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await threadRoutes.request("/threads/t1/commands", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ method: "run.start", configurable: { repo: "a/b" } }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://langgraph:2024/threads/t1/commands",
      expect.objectContaining({ method: "POST" }),
    );
    const forwarded = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(forwarded).toEqual({
      method: "run.start",
      configurable: { github_login: "alice", source: "dashboard", repo: "a/b" },
    });

    vi.unstubAllGlobals();
  });
});

describe("GET /threads/sidebar and /threads/page", () => {
  it("returns sidebar threads sorted by recency, capped at 50", async () => {
    searchThreads.mockResolvedValue([
      {
        ...makeThread("old", { title: "Old" }),
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      {
        ...makeThread("new", { title: "New" }),
        updated_at: "2026-02-01T00:00:00.000Z",
      },
    ]);
    const res = await threadRoutes.request("/threads/sidebar", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.map((t: { id: string }) => t.id)).toEqual(["new", "old"]);
  });

  it("paginates threads with clamped limits", async () => {
    searchThreads.mockResolvedValue([makeThread("t1")]);
    const res = await threadRoutes.request("/threads/page?limit=1&offset=2", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(searchThreads).toHaveBeenCalledWith({ github_login: "alice" }, { limit: 1, offset: 2 });
    const body = await res.json();
    expect(body).toMatchObject({ limit: 1, offset: 2, nextOffset: 3 });
    expect(body.threads).toHaveLength(1);

    searchThreads.mockResolvedValue([]);
    const empty = await threadRoutes.request("/threads/page?limit=500&offset=-3", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(searchThreads).toHaveBeenCalledWith(
      { github_login: "alice" },
      { limit: 100, offset: 0 },
    );
    expect((await empty.json()).nextOffset).toBeNull();
  });
});

describe("GET /threads/:threadId/pr-diff", () => {
  it("returns the PR diff for threads with a pull request", async () => {
    getThread.mockResolvedValue(
      makeThread("t1", {
        repo_full_name: "acme/widgets",
        pr: { number: 12, title: "Feature" },
      }),
    );
    fetchPrDiff.mockResolvedValue("diff --git a/x b/x");

    const res = await threadRoutes.request("/threads/t1/pr-diff", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(fetchPrDiff).toHaveBeenCalledWith("acme", "widgets", 12);
    expect(await res.text()).toBe("diff --git a/x b/x");
  });

  it("returns 404 when there is no pull request or thread", async () => {
    getThread.mockResolvedValue(makeThread("t1", { repo_full_name: "acme/widgets" }));
    const noPr = await threadRoutes.request("/threads/t1/pr-diff", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(noPr.status).toBe(404);

    getThread.mockResolvedValue({ detail: "not found" });
    const missing = await threadRoutes.request("/threads/nope/pr-diff", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(missing.status).toBe(404);
  });
});

describe("GET /threads/:threadId/recovery.patch", () => {
  it("returns the recovery patch as an attachment", async () => {
    getThread.mockResolvedValue(makeThread("t1", { recovery_patch: "diff --git a b" }));
    const res = await threadRoutes.request("/threads/t1/recovery.patch", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("t1.patch");
    expect(await res.text()).toBe("diff --git a b");
  });

  it("returns 404 when no patch exists", async () => {
    getThread.mockResolvedValue(makeThread("t1"));
    const res = await threadRoutes.request("/threads/t1/recovery.patch", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(404);
  });
});
