import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";

vi.mock("../../src/config/env.js", () => ({
  env: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));

import { requireSession, type AppEnv } from "../../src/middleware/session.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

function buildApp() {
  const app = new Hono<AppEnv>();
  app.get("/protected", requireSession, (c) => c.json({ session: c.get("session") }));
  return app;
}

describe("requireSession middleware", () => {
  it("rejects requests without a session cookie", async () => {
    const res = await buildApp().request("/protected");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Not authenticated" });
  });

  it("rejects an invalid session cookie", async () => {
    const res = await buildApp().request("/protected", {
      headers: { Cookie: `${SESSION_COOKIE}=garbage` },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Invalid session" });
  });

  it("passes and exposes the session for a valid cookie", async () => {
    const token = await signSession({
      sub: "alice",
      email: "alice@example.com",
      avatar_url: null,
    });
    const res = await buildApp().request("/protected", {
      headers: { Cookie: `${SESSION_COOKIE}=${token}` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      session: { sub: "alice", email: "alice@example.com", avatar_url: null },
    });
  });
});
