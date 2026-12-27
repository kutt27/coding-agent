import { beforeEach, describe, expect, it, vi } from "vitest";

const { getTeamCredential, saveTeamCredential, deleteTeamCredential } = vi.hoisted(() => ({
  getTeamCredential: vi.fn(),
  saveTeamCredential: vi.fn(),
  deleteTeamCredential: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: {
    DASHBOARD_JWT_SECRET: "test-jwt-secret",
    CONFIGURED_ADMINS: "alice",
    TOKEN_ENCRYPTION_KEY: "test-encryption-key",
  },
}));
vi.mock("../../src/db/queries/credentials.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/db/queries/credentials.js")>();
  return {
    ...actual,
    getTeamCredential,
    saveTeamCredential,
    deleteTeamCredential,
  };
});

import { teamCredentialRoutes } from "../../src/routes/dashboard/team-credentials.js";
import { decryptJson } from "../../src/services/encryption.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("team credentials", () => {
  it("requires a session and admin access", async () => {
    const noAuth = await teamCredentialRoutes.request("/team-credentials");
    expect(noAuth.status).toBe(401);

    const nonAdmin = await teamCredentialRoutes.request("/team-credentials", {
      headers: { Cookie: await cookieFor("carol") },
    });
    expect(nonAdmin.status).toBe(403);
  });

  it("returns statuses for both providers", async () => {
    getTeamCredential.mockImplementation(async (id: string) =>
      id === "datadog"
        ? { id: "datadog", encryptedConfig: "x", connected: true, updatedAt: new Date("2026-01-01T00:00:00.000Z") }
        : null,
    );

    const res = await teamCredentialRoutes.request("/team-credentials", {
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([
      { id: "datadog", connected: true, updatedAt: "2026-01-01T00:00:00.000Z" },
      { id: "langsmith", connected: false, updatedAt: null },
    ]);
  });

  it("stores Datadog credentials encrypted", async () => {
    const res = await teamCredentialRoutes.request("/team-credentials/datadog", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: "dd-api", appKey: "dd-app", site: "datadoghq.com" }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "datadog", connected: true });
    const [id, encrypted] = saveTeamCredential.mock.calls[0]!;
    expect(id).toBe("datadog");
    expect(encrypted).not.toContain("dd-api");
    expect(decryptJson(encrypted)).toEqual({
      apiKey: "dd-api",
      appKey: "dd-app",
      site: "datadoghq.com",
    });
  });

  it("rejects invalid Datadog payloads", async () => {
    const res = await teamCredentialRoutes.request("/team-credentials/datadog", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: "only-api-key" }),
    });
    expect(res.status).toBe(400);
    expect(saveTeamCredential).not.toHaveBeenCalled();
  });

  it("stores and deletes LangSmith credentials", async () => {
    const put = await teamCredentialRoutes.request("/team-credentials/langsmith", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: "ls-secret" }),
    });
    expect(put.status).toBe(200);
    expect(decryptJson(saveTeamCredential.mock.calls[0]![1])).toEqual({ apiKey: "ls-secret" });

    const del = await teamCredentialRoutes.request("/team-credentials/langsmith", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(del.status).toBe(200);
    expect(await del.json()).toEqual({ id: "langsmith", connected: false });
    expect(deleteTeamCredential).toHaveBeenCalledWith("langsmith");
  });

  it("deletes Datadog credentials", async () => {
    const res = await teamCredentialRoutes.request("/team-credentials/datadog", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(deleteTeamCredential).toHaveBeenCalledWith("datadog");
  });
});
