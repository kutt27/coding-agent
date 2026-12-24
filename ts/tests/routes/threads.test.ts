import { beforeEach, describe, expect, it, vi } from "vitest";

const { searchThreads, getThread, getThreadState } = vi.hoisted(() => ({
  searchThreads: vi.fn(),
  getThread: vi.fn(),
  getThreadState: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));
vi.mock("../../src/services/langgraph.js", () => ({
  searchThreads,
  getThread,
  getThreadState,
}));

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
