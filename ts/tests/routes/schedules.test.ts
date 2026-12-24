import { beforeEach, describe, expect, it, vi } from "vitest";

const { listSchedules, createSchedule, updateSchedule, deleteSchedule } = vi.hoisted(() => ({
  listSchedules: vi.fn(),
  createSchedule: vi.fn(),
  updateSchedule: vi.fn(),
  deleteSchedule: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));
vi.mock("../../src/db/queries/schedules.js", () => ({
  listSchedules,
  createSchedule,
  updateSchedule,
  deleteSchedule,
}));

import { scheduleRoutes } from "../../src/routes/dashboard/schedules.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

const sample = {
  id: "sched-1",
  createdBy: "alice",
  cron: "0 9 * * 1",
  task: "Check dependency updates",
  repoConfig: { owner: "acme", name: "widgets" },
  enabled: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("schedules CRUD", () => {
  it("requires a session", async () => {
    const res = await scheduleRoutes.request("/schedules");
    expect(res.status).toBe(401);
  });

  it("lists schedules", async () => {
    listSchedules.mockResolvedValue([sample]);
    const res = await scheduleRoutes.request("/schedules", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([sample]);
  });

  it("creates a schedule with a generated id and the session creator", async () => {
    createSchedule.mockResolvedValue(sample);
    const res = await scheduleRoutes.request("/schedules", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({
        cron: "0 9 * * 1",
        task: "Check dependency updates",
        repoConfig: { owner: "acme", name: "widgets" },
      }),
    });

    expect(res.status).toBe(201);
    expect(createSchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        createdBy: "alice",
        cron: "0 9 * * 1",
        task: "Check dependency updates",
        repoConfig: { owner: "acme", name: "widgets" },
        configurable: null,
        enabled: true,
      }),
    );
    expect(createSchedule.mock.calls[0]![0].id).toEqual(expect.any(String));
  });

  it("rejects invalid create payloads", async () => {
    const res = await scheduleRoutes.request("/schedules", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ cron: "", task: "x" }),
    });
    expect(res.status).toBe(400);
    expect(createSchedule).not.toHaveBeenCalled();
  });

  it("patches a schedule or returns 404", async () => {
    updateSchedule.mockResolvedValue({ ...sample, enabled: false });
    const ok = await scheduleRoutes.request("/schedules/sched-1", {
      method: "PATCH",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    });
    expect(ok.status).toBe(200);
    expect(updateSchedule).toHaveBeenCalledWith("sched-1", { enabled: false });

    updateSchedule.mockResolvedValue(null);
    const missing = await scheduleRoutes.request("/schedules/nope", {
      method: "PATCH",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    });
    expect(missing.status).toBe(404);
  });

  it("rejects invalid patch payloads", async () => {
    const res = await scheduleRoutes.request("/schedules/sched-1", {
      method: "PATCH",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ cron: "" }),
    });
    expect(res.status).toBe(400);
  });

  it("deletes a schedule or returns 404", async () => {
    deleteSchedule.mockResolvedValue(true);
    const ok = await scheduleRoutes.request("/schedules/sched-1", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });

    deleteSchedule.mockResolvedValue(false);
    const missing = await scheduleRoutes.request("/schedules/nope", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(missing.status).toBe(404);
  });
});
