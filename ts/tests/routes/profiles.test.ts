import { beforeEach, describe, expect, it, vi } from "vitest";

const { getProfile, upsertProfile } = vi.hoisted(() => ({
  getProfile: vi.fn(),
  upsertProfile: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));
vi.mock("../../src/db/queries/profiles.js", () => ({ getProfile, upsertProfile }));

import { profileRoutes } from "../../src/routes/dashboard/profiles.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

const sampleProfile = {
  login: "alice",
  defaultModel: "claude-sonnet-4-5",
  reasoningEffort: "medium",
  defaultSubagentModel: null,
  subagentReasoningEffort: null,
  defaultRepo: "langchain-ai/open-swe",
  baseBranch: "main",
  branchPrefix: null,
  autoFixCi: true,
  createPrs: false,
  reviewDraftPrs: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /profile", () => {
  it("requires a session", async () => {
    const res = await profileRoutes.request("/profile");
    expect(res.status).toBe(401);
  });

  it("returns the existing profile", async () => {
    getProfile.mockResolvedValue(sampleProfile);
    const res = await profileRoutes.request("/profile", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(sampleProfile);
    expect(upsertProfile).not.toHaveBeenCalled();
  });

  it("creates a default profile when none exists", async () => {
    getProfile.mockResolvedValue(null);
    upsertProfile.mockResolvedValue(sampleProfile);

    const res = await profileRoutes.request("/profile", {
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(200);
    expect(upsertProfile).toHaveBeenCalledWith("alice", {});
    expect(await res.json()).toEqual(sampleProfile);
  });
});

describe("PUT /profile", () => {
  it("requires a session", async () => {
    const res = await profileRoutes.request("/profile", {
      method: "PUT",
      body: JSON.stringify({ createPrs: true }),
    });
    expect(res.status).toBe(401);
  });

  it("rejects invalid payloads", async () => {
    const res = await profileRoutes.request("/profile", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ defaultRepo: "not-a-repo" }),
    });
    expect(res.status).toBe(400);
    expect(upsertProfile).not.toHaveBeenCalled();
  });

  it("rejects non-JSON bodies", async () => {
    const res = await profileRoutes.request("/profile", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: "nope",
    });
    expect(res.status).toBe(400);
  });

  it("updates the profile for the session user", async () => {
    upsertProfile.mockResolvedValue({ ...sampleProfile, createPrs: true });
    const res = await profileRoutes.request("/profile", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ createPrs: true, defaultRepo: "langchain-ai/open-swe" }),
    });

    expect(res.status).toBe(200);
    expect(upsertProfile).toHaveBeenCalledWith("alice", {
      createPrs: true,
      defaultRepo: "langchain-ai/open-swe",
    });
    expect((await res.json()).createPrs).toBe(true);
  });
});
