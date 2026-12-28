import { beforeEach, describe, expect, it, vi } from "vitest";

const { listRepoSnapshots, getRepoSnapshot, upsertRepoSnapshot, deleteRepoSnapshot } =
  vi.hoisted(() => ({
    listRepoSnapshots: vi.fn(),
    getRepoSnapshot: vi.fn(),
    upsertRepoSnapshot: vi.fn(),
    deleteRepoSnapshot: vi.fn(),
  }));

vi.mock("../../src/config/env.js", () => ({
  env: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));
vi.mock("../../src/db/queries/snapshots.js", () => ({
  listRepoSnapshots,
  getRepoSnapshot,
  upsertRepoSnapshot,
  deleteRepoSnapshot,
}));

import { snapshotRoutes } from "../../src/routes/dashboard/snapshots.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

const sample = {
  fullName: "acme/widgets",
  dockerfile: "FROM node:22",
  status: "pending",
  snapshotId: null,
  createdBy: "alice",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("repo snapshots", () => {
  it("requires a session", async () => {
    const res = await snapshotRoutes.request("/repo-snapshots");
    expect(res.status).toBe(401);
  });

  it("lists snapshots", async () => {
    listRepoSnapshots.mockResolvedValue([sample]);
    const res = await snapshotRoutes.request("/repo-snapshots", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([sample]);
  });

  it("gets a snapshot or 404", async () => {
    getRepoSnapshot.mockResolvedValue(sample);
    const ok = await snapshotRoutes.request("/repo-snapshots/acme/widgets", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(ok.status).toBe(200);
    expect(getRepoSnapshot).toHaveBeenCalledWith("acme/widgets");

    getRepoSnapshot.mockResolvedValue(null);
    const missing = await snapshotRoutes.request("/repo-snapshots/acme/nope", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(missing.status).toBe(404);
  });

  it("upserts a dockerfile snapshot", async () => {
    upsertRepoSnapshot.mockResolvedValue(sample);
    const res = await snapshotRoutes.request("/repo-snapshots/acme/widgets", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ dockerfile: "FROM node:22" }),
    });
    expect(res.status).toBe(200);
    expect(upsertRepoSnapshot).toHaveBeenCalledWith("acme/widgets", "FROM node:22", "alice");
  });

  it("rejects invalid dockerfiles", async () => {
    const res = await snapshotRoutes.request("/repo-snapshots/acme/widgets", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ dockerfile: "" }),
    });
    expect(res.status).toBe(400);
    expect(upsertRepoSnapshot).not.toHaveBeenCalled();
  });

  it("deletes snapshots or returns 404", async () => {
    deleteRepoSnapshot.mockResolvedValue(true);
    const ok = await snapshotRoutes.request("/repo-snapshots/acme/widgets", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });

    deleteRepoSnapshot.mockResolvedValue(false);
    const missing = await snapshotRoutes.request("/repo-snapshots/acme/nope", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(missing.status).toBe(404);
  });
});
