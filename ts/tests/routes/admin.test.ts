import { beforeEach, describe, expect, it, vi } from "vitest";

const { listUserMappings, deleteUserMapping, listRuns, cancelRun } = vi.hoisted(() => ({
  listUserMappings: vi.fn(),
  deleteUserMapping: vi.fn(),
  listRuns: vi.fn(),
  cancelRun: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: {
    DASHBOARD_JWT_SECRET: "test-jwt-secret",
    CONFIGURED_ADMINS: "alice",
  },
}));
vi.mock("../../src/db/queries/mappings.js", () => ({ listUserMappings, deleteUserMapping }));
vi.mock("../../src/services/langgraph.js", () => ({ listRuns, cancelRun }));

import { adminRoutes } from "../../src/routes/dashboard/admin.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  cancelRun.mockResolvedValue(undefined);
});

describe("admin routes", () => {
  it("requires a session", async () => {
    const res = await adminRoutes.request("/user-mappings");
    expect(res.status).toBe(401);
  });

  it("rejects non-admins", async () => {
    const res = await adminRoutes.request("/user-mappings", {
      headers: { Cookie: await cookieFor("carol") },
    });
    expect(res.status).toBe(403);
    expect(listUserMappings).not.toHaveBeenCalled();
  });

  it("lists user mappings for admins", async () => {
    listUserMappings.mockResolvedValue([
      {
        githubLogin: "alice",
        workEmail: "alice@example.com",
        slackUserId: "U1",
        source: "slack_oauth",
        status: "active",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    const res = await adminRoutes.request("/user-mappings", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toHaveLength(1);
  });

  it("deletes user mappings or returns 404", async () => {
    deleteUserMapping.mockResolvedValue(true);
    const ok = await adminRoutes.request("/user-mappings/alice", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(ok.status).toBe(200);
    expect(deleteUserMapping).toHaveBeenCalledWith("alice");

    deleteUserMapping.mockResolvedValue(false);
    const missing = await adminRoutes.request("/user-mappings/nope", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(missing.status).toBe(404);
  });

  it("reports reviewer eval status", async () => {
    const res = await adminRoutes.request("/evals/reviewer", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "idle", latestRun: null });
  });

  it("cancels active runs on a thread", async () => {
    listRuns.mockResolvedValue([
      { run_id: "r1", status: "running" },
      { run_id: "r2", status: "success" },
      { run_id: "r3", status: "pending" },
    ]);
    const res = await adminRoutes.request("/threads/t1/cancel", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ cancelled: ["r1", "r3"] });
    expect(cancelRun).toHaveBeenCalledTimes(2);
  });
});
