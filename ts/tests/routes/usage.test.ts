import { beforeEach, describe, expect, it, vi } from "vitest";

const { searchThreads } = vi.hoisted(() => ({ searchThreads: vi.fn() }));

vi.mock("../../src/config/env.js", () => ({
  env: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));
vi.mock("../../src/services/langgraph.js", () => ({ searchThreads }));

import { usageRoutes } from "../../src/routes/dashboard/usage.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

function thread(login: string | undefined, updatedAt: string, resolved = false) {
  return {
    thread_id: Math.random().toString(),
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: updatedAt,
    status: "idle",
    values: {},
    interrupts: {},
    metadata: { ...(login ? { github_login: login } : {}), resolved },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /agent-usage-leaderboard", () => {
  it("requires a session", async () => {
    const res = await usageRoutes.request("/agent-usage-leaderboard");
    expect(res.status).toBe(401);
  });

  it("aggregates threads per user sorted by usage", async () => {
    searchThreads.mockResolvedValue([
      thread("alice", "2026-01-02T00:00:00.000Z", true),
      thread("alice", "2026-01-05T00:00:00.000Z"),
      thread("bob", "2026-01-03T00:00:00.000Z"),
      thread(undefined, "2026-01-04T00:00:00.000Z"),
    ]);

    const res = await usageRoutes.request("/agent-usage-leaderboard", {
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([
      { login: "alice", threads: 2, resolved: 1, lastActiveAt: "2026-01-05T00:00:00.000Z" },
      { login: "bob", threads: 1, resolved: 0, lastActiveAt: "2026-01-03T00:00:00.000Z" },
    ]);
  });

  it("returns an empty leaderboard when there are no threads", async () => {
    searchThreads.mockResolvedValue([]);
    const res = await usageRoutes.request("/agent-usage-leaderboard", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(await res.json()).toEqual([]);
  });
});
