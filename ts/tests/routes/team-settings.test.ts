import { beforeEach, describe, expect, it, vi } from "vitest";

const { getTeamSettings, updateTeamSettings } = vi.hoisted(() => ({
  getTeamSettings: vi.fn(),
  updateTeamSettings: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: {
    DASHBOARD_JWT_SECRET: "test-jwt-secret",
    CONFIGURED_ADMINS: "alice",
  },
}));
vi.mock("../../src/db/queries/settings.js", () => ({ getTeamSettings, updateTeamSettings }));

import { teamSettingsRoutes } from "../../src/routes/dashboard/team-settings.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

const sampleSettings = {
  id: "default",
  reviewDraftPrs: false,
  prSummaries: true,
  reviewTraceLinks: true,
  gatewayEnabled: null,
  fableEnabled: false,
  orgGuidelines: null,
  defaultAgentModel: null,
  defaultAgentReasoningEffort: null,
  defaultAgentSubagentModel: null,
  defaultAgentSubagentEffort: null,
  defaultRepo: null,
  defaultReviewerModel: null,
  defaultReviewerEffort: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /team-settings", () => {
  it("requires a session", async () => {
    const res = await teamSettingsRoutes.request("/team-settings");
    expect(res.status).toBe(401);
  });

  it("returns settings to any authenticated user", async () => {
    getTeamSettings.mockResolvedValue(sampleSettings);
    const res = await teamSettingsRoutes.request("/team-settings", {
      headers: { Cookie: await cookieFor("carol") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(sampleSettings);
  });
});

describe("PUT /team-settings", () => {
  it("requires a session", async () => {
    const res = await teamSettingsRoutes.request("/team-settings", {
      method: "PUT",
      body: JSON.stringify({ prSummaries: false }),
    });
    expect(res.status).toBe(401);
  });

  it("rejects non-admins", async () => {
    const res = await teamSettingsRoutes.request("/team-settings", {
      method: "PUT",
      headers: { Cookie: await cookieFor("carol"), "Content-Type": "application/json" },
      body: JSON.stringify({ prSummaries: false }),
    });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Admin access required" });
    expect(updateTeamSettings).not.toHaveBeenCalled();
  });

  it("rejects invalid payloads for admins", async () => {
    const res = await teamSettingsRoutes.request("/team-settings", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ defaultRepo: "invalid" }),
    });
    expect(res.status).toBe(400);
    expect(updateTeamSettings).not.toHaveBeenCalled();
  });

  it("updates settings for admins", async () => {
    updateTeamSettings.mockResolvedValue({ ...sampleSettings, prSummaries: false });
    const res = await teamSettingsRoutes.request("/team-settings", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ prSummaries: false, defaultRepo: "langchain-ai/open-swe" }),
    });

    expect(res.status).toBe(200);
    expect(updateTeamSettings).toHaveBeenCalledWith({
      prSummaries: false,
      defaultRepo: "langchain-ai/open-swe",
    });
    expect((await res.json()).prSummaries).toBe(false);
  });
});
