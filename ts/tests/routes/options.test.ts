import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/config/env.js", () => ({
  env: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));

import { MODEL_OPTIONS, optionsRoutes } from "../../src/routes/dashboard/options.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function sessionCookie() {
  const token = await signSession({ sub: "alice", email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

describe("GET /options", () => {
  it("requires a session", async () => {
    const res = await optionsRoutes.request("/options");
    expect(res.status).toBe(401);
  });

  it("returns the model catalog", async () => {
    const res = await optionsRoutes.request("/options", {
      headers: { Cookie: await sessionCookie() },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.models).toEqual(MODEL_OPTIONS);
    expect(body.models.length).toBeGreaterThan(0);
  });

  it("has consistent model definitions", () => {
    const ids = new Set<string>();
    for (const model of MODEL_OPTIONS) {
      expect(ids.has(model.id)).toBe(false);
      ids.add(model.id);
      expect(model.efforts.length).toBeGreaterThan(0);
      expect(model.efforts).toContain(model.defaultEffort);
      expect(model.label.length).toBeGreaterThan(0);
    }
  });
});
