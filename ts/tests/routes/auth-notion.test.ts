import { beforeEach, describe, expect, it, vi } from "vitest";

const { fakeEnv, saveUserCredential } = vi.hoisted(() => ({
  fakeEnv: {
    DASHBOARD_BASE_URL: "http://localhost:5173",
    DASHBOARD_API_BASE_URL: undefined as string | undefined,
    DASHBOARD_JWT_SECRET: "test-jwt-secret",
    NOTION_CLIENT_ID: "notion-client-id" as string | undefined,
    NOTION_CLIENT_SECRET: "notion-client-secret" as string | undefined,
    TOKEN_ENCRYPTION_KEY: "test-encryption-key",
    PORT: 3000,
  },
  saveUserCredential: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({ env: fakeEnv }));
vi.mock("../../src/db/queries/credentials.js", () => ({ saveUserCredential }));

import { notionAuthRoutes } from "../../src/routes/auth/notion.js";
import { decryptJson } from "../../src/services/encryption.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  fakeEnv.NOTION_CLIENT_ID = "notion-client-id";
  fakeEnv.NOTION_CLIENT_SECRET = "notion-client-secret";
  saveUserCredential.mockResolvedValue(undefined);
  vi.unstubAllGlobals();
});

describe("Notion OAuth", () => {
  it("requires a session", async () => {
    const res = await notionAuthRoutes.request("/login");
    expect(res.status).toBe(401);
  });

  it("returns 503 when not configured", async () => {
    fakeEnv.NOTION_CLIENT_ID = undefined;
    const res = await notionAuthRoutes.request("/login", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(503);
  });

  it("redirects to Notion with state and state cookie", async () => {
    const res = await notionAuthRoutes.request("/login", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(302);
    const location = new URL(res.headers.get("location")!);
    expect(location.origin + location.pathname).toBe("https://api.notion.com/v1/oauth/authorize");
    expect(location.searchParams.get("client_id")).toBe("notion-client-id");
    expect(location.searchParams.get("response_type")).toBe("code");
    expect(location.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/dashboard/api/notion/callback",
    );
    const state = location.searchParams.get("state");
    expect(res.headers.get("set-cookie")).toContain(`osw_notion_oauth_state=${state}`);
  });

  it("rejects mismatched state", async () => {
    const res = await notionAuthRoutes.request("/callback?code=c&state=wrong", {
      headers: { Cookie: `${await cookieFor("alice")}; osw_notion_oauth_state=right` },
    });
    expect(res.status).toBe(400);
    expect(saveUserCredential).not.toHaveBeenCalled();
  });

  it("exchanges the code, stores encrypted credentials, and redirects", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: "secret_notion_token",
          workspace_id: "ws-1",
          workspace_name: "Acme",
          bot_id: "bot-1",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await notionAuthRoutes.request("/callback?code=code1&state=state1", {
      headers: { Cookie: `${await cookieFor("alice")}; osw_notion_oauth_state=state1` },
    });

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("http://localhost:5173");
    expect(fetchMock.mock.calls[0]![0]).toBe("https://api.notion.com/v1/oauth/token");
    const init = fetchMock.mock.calls[0]![1];
    expect(init.headers.Authorization).toBe(
      `Basic ${Buffer.from("notion-client-id:notion-client-secret").toString("base64")}`,
    );

    expect(saveUserCredential).toHaveBeenCalledTimes(1);
    const [login, provider, encrypted] = saveUserCredential.mock.calls[0]!;
    expect(login).toBe("alice");
    expect(provider).toBe("notion");
    expect(encrypted).not.toContain("secret_notion_token");
    expect(decryptJson(encrypted)).toEqual({
      accessToken: "secret_notion_token",
      workspaceId: "ws-1",
      workspaceName: "Acme",
      botId: "bot-1",
    });
  });

  it("returns 400 when Notion rejects the exchange", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }),
      ),
    );
    const res = await notionAuthRoutes.request("/callback?code=c&state=s", {
      headers: { Cookie: `${await cookieFor("alice")}; osw_notion_oauth_state=s` },
    });
    expect(res.status).toBe(400);
    expect(saveUserCredential).not.toHaveBeenCalled();
  });
});
