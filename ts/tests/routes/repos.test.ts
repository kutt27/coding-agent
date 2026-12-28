import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  listInstallationRepos,
  getMappingByGithubLogin,
  toUserMapping,
  listEnabledReviewRepos,
  setEnabledReviewRepo,
} = vi.hoisted(() => ({
  listInstallationRepos: vi.fn(),
  getMappingByGithubLogin: vi.fn(),
  toUserMapping: vi.fn((row: unknown) => row),
  listEnabledReviewRepos: vi.fn(),
  setEnabledReviewRepo: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: {
    DASHBOARD_JWT_SECRET: "test-jwt-secret",
    CONFIGURED_ADMINS: "alice",
  },
}));
vi.mock("../../src/services/github.js", () => ({ listInstallationRepos }));
vi.mock("../../src/db/queries/mappings.js", () => ({ getMappingByGithubLogin, toUserMapping }));
vi.mock("../../src/db/queries/settings.js", () => ({
  listEnabledReviewRepos,
  setEnabledReviewRepo,
}));

import { repoRoutes } from "../../src/routes/dashboard/repos.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  toUserMapping.mockImplementation((row: unknown) => row);
});

describe("GET /repos", () => {
  it("requires a session", async () => {
    const res = await repoRoutes.request("/repos");
    expect(res.status).toBe(401);
  });

  it("lists installation repos", async () => {
    listInstallationRepos.mockResolvedValue([
      { owner: "acme", name: "widgets", fullName: "acme/widgets" },
    ]);
    const res = await repoRoutes.request("/repos", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([
      { owner: "acme", name: "widgets", fullName: "acme/widgets" },
    ]);
  });
});

describe("GET /my-mapping", () => {
  it("returns the mapping for the session user or null", async () => {
    getMappingByGithubLogin.mockResolvedValue({
      githubLogin: "alice",
      slackUserId: "U1",
      workEmail: "alice@example.com",
      source: "slack_oauth",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const res = await repoRoutes.request("/my-mapping", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(getMappingByGithubLogin).toHaveBeenCalledWith("alice");
    expect(await res.json()).toMatchObject({ githubLogin: "alice", slackUserId: "U1" });

    getMappingByGithubLogin.mockResolvedValue(null);
    const none = await repoRoutes.request("/my-mapping", {
      headers: { Cookie: await cookieFor("bob") },
    });
    expect(await none.json()).toBeNull();
  });
});

describe("enabled review repos", () => {
  it("lists enabled review repos for any user", async () => {
    listEnabledReviewRepos.mockResolvedValue([{ fullName: "acme/widgets", enabled: true }]);
    const res = await repoRoutes.request("/enabled-review-repos", {
      headers: { Cookie: await cookieFor("carol") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ fullName: "acme/widgets", enabled: true }]);
  });

  it("restricts toggling to admins", async () => {
    const res = await repoRoutes.request("/enabled-review-repos", {
      method: "PUT",
      headers: { Cookie: await cookieFor("carol"), "Content-Type": "application/json" },
      body: JSON.stringify({ fullName: "acme/widgets", enabled: true }),
    });
    expect(res.status).toBe(403);
    expect(setEnabledReviewRepo).not.toHaveBeenCalled();
  });

  it("validates and toggles for admins", async () => {
    const invalid = await repoRoutes.request("/enabled-review-repos", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ fullName: "not-a-repo", enabled: true }),
    });
    expect(invalid.status).toBe(400);

    setEnabledReviewRepo.mockResolvedValue({ fullName: "acme/widgets", enabled: false });
    const ok = await repoRoutes.request("/enabled-review-repos", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ fullName: "acme/widgets", enabled: false }),
    });
    expect(ok.status).toBe(200);
    expect(setEnabledReviewRepo).toHaveBeenCalledWith("acme/widgets", false);
    expect(await ok.json()).toEqual({ fullName: "acme/widgets", enabled: false });
  });
});
