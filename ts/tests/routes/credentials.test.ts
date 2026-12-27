import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUserCredential, saveUserCredential, deleteUserCredential } = vi.hoisted(() => ({
  getUserCredential: vi.fn(),
  saveUserCredential: vi.fn(),
  deleteUserCredential: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: {
    DASHBOARD_JWT_SECRET: "test-jwt-secret",
    TOKEN_ENCRYPTION_KEY: "test-encryption-key",
  },
}));
vi.mock("../../src/db/queries/credentials.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/db/queries/credentials.js")>();
  return {
    ...actual,
    getUserCredential,
    saveUserCredential,
    deleteUserCredential,
  };
});

import { credentialRoutes } from "../../src/routes/dashboard/credentials.js";
import { decryptJson } from "../../src/services/encryption.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("my-credentials", () => {
  it("requires a session", async () => {
    const res = await credentialRoutes.request("/my-credentials/currents");
    expect(res.status).toBe(401);
  });

  it("reports disconnected status when no row exists", async () => {
    getUserCredential.mockResolvedValue(null);
    const res = await credentialRoutes.request("/my-credentials/currents", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      provider: "currents",
      connected: false,
      updatedAt: null,
    });
  });

  it("reports connected status with updatedAt", async () => {
    getUserCredential.mockResolvedValue({
      login: "alice",
      provider: "currents",
      encryptedConfig: "x",
      connected: true,
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    });
    const res = await credentialRoutes.request("/my-credentials/currents", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(await res.json()).toEqual({
      provider: "currents",
      connected: true,
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
  });

  it("stores Currents credentials encrypted", async () => {
    const res = await credentialRoutes.request("/my-credentials/currents", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: "curr_secret" }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ provider: "currents", connected: true });
    expect(saveUserCredential).toHaveBeenCalledTimes(1);
    const [login, provider, encrypted] = saveUserCredential.mock.calls[0]!;
    expect(login).toBe("alice");
    expect(provider).toBe("currents");
    expect(encrypted).not.toContain("curr_secret");
    expect(decryptJson(encrypted)).toEqual({ apiKey: "curr_secret" });
  });

  it("rejects invalid Currents payloads", async () => {
    const res = await credentialRoutes.request("/my-credentials/currents", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: "" }),
    });
    expect(res.status).toBe(400);
    expect(saveUserCredential).not.toHaveBeenCalled();
  });

  it("disconnects Currents and Notion credentials", async () => {
    deleteUserCredential.mockResolvedValue(true);

    const currents = await credentialRoutes.request("/my-credentials/currents", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(currents.status).toBe(200);
    expect(await currents.json()).toEqual({ provider: "currents", connected: false });
    expect(deleteUserCredential).toHaveBeenCalledWith("alice", "currents");

    const notion = await credentialRoutes.request("/my-credentials/notion", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(notion.status).toBe(200);
    expect(await notion.json()).toEqual({ provider: "notion", connected: false });
    expect(deleteUserCredential).toHaveBeenCalledWith("alice", "notion");
  });
});
