import { beforeEach, describe, expect, it, vi } from "vitest";

const { fakeEnv, exchangeGithubCode, fetchGithubUser, upsertUser } = vi.hoisted(() => ({
  fakeEnv: {
    DASHBOARD_BASE_URL: "http://localhost:5173",
    DASHBOARD_API_BASE_URL: undefined as string | undefined,
    DASHBOARD_JWT_SECRET: "test-jwt-secret",
    GITHUB_APP_CLIENT_ID: "client-id",
    GITHUB_APP_CLIENT_SECRET: "client-secret",
    TOKEN_ENCRYPTION_KEY: "test-encryption-key",
    PORT: 3000,
  },
  exchangeGithubCode: vi.fn(),
  fetchGithubUser: vi.fn(),
  upsertUser: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({ env: fakeEnv }));
vi.mock("../../src/services/github-auth.js", () => ({
  exchangeGithubCode,
  fetchGithubUser,
  parseExpiry: (seconds: number | undefined) =>
    seconds ? new Date(Date.now() + seconds * 1000) : null,
}));
vi.mock("../../src/db/queries/users.js", () => ({ upsertUser }));

import { githubAuthRoutes } from "../../src/routes/auth/github.js";
import { decryptToken } from "../../src/services/encryption.js";
import { OAUTH_STATE_COOKIE, SESSION_COOKIE, verifySession } from "../../src/services/session.js";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /login", () => {
  it("redirects to GitHub with state and sets the state cookie", async () => {
    const res = await githubAuthRoutes.request("/login");
    expect(res.status).toBe(302);

    const location = new URL(res.headers.get("location")!);
    expect(location.origin + location.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(location.searchParams.get("client_id")).toBe("client-id");
    expect(location.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/dashboard/api/auth/callback",
    );

    const state = location.searchParams.get("state");
    expect(state).toBeTruthy();

    const setCookie = res.headers.get("set-cookie")!;
    expect(setCookie).toContain(`${OAUTH_STATE_COOKIE}=${state}`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Path=/dashboard/api/auth");
  });

  it("uses DASHBOARD_API_BASE_URL when configured", async () => {
    fakeEnv.DASHBOARD_API_BASE_URL = "https://api.example.com";
    const res = await githubAuthRoutes.request("/login");
    const location = new URL(res.headers.get("location")!);
    expect(location.searchParams.get("redirect_uri")).toBe(
      "https://api.example.com/dashboard/api/auth/callback",
    );
    expect(res.headers.get("set-cookie")).toContain("Secure");
    fakeEnv.DASHBOARD_API_BASE_URL = undefined;
  });
});

describe("GET /callback", () => {
  it("rejects a missing or mismatched state", async () => {
    const missing = await githubAuthRoutes.request("/callback?code=abc");
    expect(missing.status).toBe(400);

    const mismatch = await githubAuthRoutes.request("/callback?code=abc&state=wrong", {
      headers: { Cookie: `${OAUTH_STATE_COOKIE}=right` },
    });
    expect(mismatch.status).toBe(400);
    expect(exchangeGithubCode).not.toHaveBeenCalled();
  });

  it("exchanges the code, stores encrypted tokens, sets session, and redirects", async () => {
    exchangeGithubCode.mockResolvedValue({
      access_token: "gho_access",
      token_type: "bearer",
      scope: "repo",
      refresh_token: "ghr_refresh",
      expires_in: 28800,
      refresh_token_expires_in: 15897600,
    });
    fetchGithubUser.mockResolvedValue({
      login: "alice",
      email: "alice@example.com",
      avatarUrl: "https://avatars.example.com/alice",
    });

    const res = await githubAuthRoutes.request("/callback?code=code123&state=state123", {
      headers: { Cookie: `${OAUTH_STATE_COOKIE}=state123` },
    });

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("http://localhost:5173");
    expect(exchangeGithubCode).toHaveBeenCalledWith("code123");
    expect(fetchGithubUser).toHaveBeenCalledWith("gho_access");

    expect(upsertUser).toHaveBeenCalledTimes(1);
    const stored = upsertUser.mock.calls[0]![0];
    expect(stored.login).toBe("alice");
    expect(stored.email).toBe("alice@example.com");
    expect(stored.encryptedGhToken).not.toBe("gho_access");
    expect(decryptToken(stored.encryptedGhToken)).toBe("gho_access");
    expect(decryptToken(stored.encryptedGhRefreshToken)).toBe("ghr_refresh");
    expect(stored.tokenExpiresAt).toBeInstanceOf(Date);
    expect(stored.refreshTokenExpiresAt).toBeInstanceOf(Date);

    const setCookie = res.headers.get("set-cookie")!;
    expect(setCookie).toContain(`${SESSION_COOKIE}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Path=/");

    const sessionCookie = setCookie.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))![1]!;
    expect(await verifySession(sessionCookie)).toEqual({
      sub: "alice",
      email: "alice@example.com",
      avatar_url: "https://avatars.example.com/alice",
    });
  });

  it("stores null refresh token when GitHub does not return one", async () => {
    exchangeGithubCode.mockResolvedValue({
      access_token: "gho_only",
      token_type: "bearer",
      scope: "repo",
    });
    fetchGithubUser.mockResolvedValue({ login: "bob", email: null, avatarUrl: null });

    await githubAuthRoutes.request("/callback?code=c&state=s", {
      headers: { Cookie: `${OAUTH_STATE_COOKIE}=s` },
    });

    const stored = upsertUser.mock.calls[0]![0];
    expect(stored.encryptedGhRefreshToken).toBeNull();
    expect(stored.tokenExpiresAt).toBeNull();
    expect(stored.refreshTokenExpiresAt).toBeNull();
  });
});

describe("POST /logout", () => {
  it("clears the session cookie", async () => {
    const res = await githubAuthRoutes.request("/logout", { method: "POST" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("set-cookie")).toContain(`${SESSION_COOKIE}=;`);
  });
});
