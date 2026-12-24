import { beforeEach, describe, expect, it, vi } from "vitest";

const { fakeEnv } = vi.hoisted(() => ({
  fakeEnv: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));

vi.mock("../../src/config/env.js", () => ({ env: fakeEnv }));

import { signSession, verifySession } from "../../src/services/session.js";

beforeEach(() => {
  fakeEnv.DASHBOARD_JWT_SECRET = "test-jwt-secret";
});

describe("session tokens", () => {
  it("round-trips a session payload", async () => {
    const token = await signSession({
      sub: "alice",
      email: "alice@example.com",
      avatar_url: "https://avatars.example.com/alice",
    });
    const payload = await verifySession(token);
    expect(payload).toEqual({
      sub: "alice",
      email: "alice@example.com",
      avatar_url: "https://avatars.example.com/alice",
    });
  });

  it("handles null email and avatar", async () => {
    const token = await signSession({ sub: "bob", email: null, avatar_url: null });
    expect(await verifySession(token)).toEqual({ sub: "bob", email: null, avatar_url: null });
  });

  it("rejects a tampered token", async () => {
    const token = await signSession({ sub: "alice", email: null, avatar_url: null });
    const tampered = `${token.slice(0, -2)}xx`;
    expect(await verifySession(tampered)).toBeNull();
  });

  it("rejects a token signed with a different secret", async () => {
    const token = await signSession({ sub: "alice", email: null, avatar_url: null });
    fakeEnv.DASHBOARD_JWT_SECRET = "other-secret";
    expect(await verifySession(token)).toBeNull();
  });

  it("rejects garbage input", async () => {
    expect(await verifySession("not-a-jwt")).toBeNull();
    expect(await verifySession("")).toBeNull();
  });
});
