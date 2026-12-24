import { describe, expect, it, vi } from "vitest";

const { fakeEnv } = vi.hoisted(() => ({
  fakeEnv: {
    DASHBOARD_JWT_SECRET: "test-jwt-secret",
    CONFIGURED_ADMINS: "alice, Bob",
  },
}));

vi.mock("../../src/config/env.js", () => ({ env: fakeEnv }));

import { meRoutes } from "../../src/routes/dashboard/me.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string, email: string | null = null) {
  const token = await signSession({ sub: login, email, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

describe("GET /me", () => {
  it("requires a session", async () => {
    const res = await meRoutes.request("/me");
    expect(res.status).toBe(401);
  });

  it("returns the session user with isAdmin false for non-admins", async () => {
    const res = await meRoutes.request("/me", {
      headers: { Cookie: await cookieFor("carol", "carol@example.com") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      login: "carol",
      email: "carol@example.com",
      avatarUrl: null,
      isAdmin: false,
    });
  });

  it("marks configured admins case-insensitively", async () => {
    const res = await meRoutes.request("/me", {
      headers: { Cookie: await cookieFor("ALICE") },
    });
    expect(res.status).toBe(200);
    expect((await res.json()).isAdmin).toBe(true);
  });

  it("trims whitespace in CONFIGURED_ADMINS", async () => {
    const res = await meRoutes.request("/me", {
      headers: { Cookie: await cookieFor("bob") },
    });
    expect((await res.json()).isAdmin).toBe(true);
  });
});
