import { beforeEach, describe, expect, it, vi } from "vitest";

const { fakeEnv, upsertUserMapping, usersInfo } = vi.hoisted(() => ({
  fakeEnv: {
    DASHBOARD_BASE_URL: "http://localhost:5173",
    DASHBOARD_API_BASE_URL: undefined as string | undefined,
    DASHBOARD_JWT_SECRET: "test-jwt-secret",
    SLACK_CLIENT_ID: "slack-client-id" as string | undefined,
    SLACK_CLIENT_SECRET: "slack-client-secret" as string | undefined,
    PORT: 3000,
  },
  upsertUserMapping: vi.fn(),
  usersInfo: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({ env: fakeEnv }));
vi.mock("../../src/db/queries/mappings.js", () => ({ upsertUserMapping }));
vi.mock("../../src/services/slack.js", () => ({
  getSlackClient: () => ({ users: { info: usersInfo } }),
}));

import { slackAuthRoutes } from "../../src/routes/auth/slack.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string, email: string | null = null) {
  const token = await signSession({ sub: login, email, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  fakeEnv.SLACK_CLIENT_ID = "slack-client-id";
  fakeEnv.SLACK_CLIENT_SECRET = "slack-client-secret";
  upsertUserMapping.mockResolvedValue(undefined);
  usersInfo.mockResolvedValue({ user: { profile: { email: "slack@example.com" } } });
  vi.unstubAllGlobals();
});

describe("Slack OAuth", () => {
  it("requires a session", async () => {
    const res = await slackAuthRoutes.request("/login");
    expect(res.status).toBe(401);
  });

  it("returns 503 when not configured", async () => {
    fakeEnv.SLACK_CLIENT_ID = undefined;
    const res = await slackAuthRoutes.request("/login", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(503);
  });

  it("redirects to Slack with state and sets the state cookie", async () => {
    const res = await slackAuthRoutes.request("/login", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(302);
    const location = new URL(res.headers.get("location")!);
    expect(location.origin + location.pathname).toBe("https://slack.com/oauth/v2/authorize");
    expect(location.searchParams.get("client_id")).toBe("slack-client-id");
    expect(location.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/dashboard/api/slack/callback",
    );
    const state = location.searchParams.get("state");
    expect(res.headers.get("set-cookie")).toContain(`osw_slack_oauth_state=${state}`);
  });

  it("rejects mismatched state", async () => {
    const res = await slackAuthRoutes.request("/callback?code=c&state=wrong", {
      headers: { Cookie: `${await cookieFor("alice")}; osw_slack_oauth_state=right` },
    });
    expect(res.status).toBe(400);
    expect(upsertUserMapping).not.toHaveBeenCalled();
  });

  it("exchanges the code, stores the mapping, and redirects", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, authed_user: { id: "U999" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await slackAuthRoutes.request("/callback?code=code1&state=state1", {
      headers: { Cookie: `${await cookieFor("alice")}; osw_slack_oauth_state=state1` },
    });

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("http://localhost:5173");
    expect(fetchMock.mock.calls[0]![0]).toBe("https://slack.com/api/oauth.v2.access");
    expect(usersInfo).toHaveBeenCalledWith({ user: "U999" });
    expect(upsertUserMapping).toHaveBeenCalledWith({
      githubLogin: "alice",
      slackUserId: "U999",
      workEmail: "slack@example.com",
      source: "slack_oauth",
      status: "active",
    });
  });

  it("falls back to the session email when Slack profile lookup fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: true, authed_user: { id: "U999" } }), {
          status: 200,
        }),
      ),
    );
    usersInfo.mockRejectedValue(new Error("missing_scope"));

    await slackAuthRoutes.request("/callback?code=c&state=s", {
      headers: { Cookie: `${await cookieFor("alice", "alice@example.com")}; osw_slack_oauth_state=s` },
    });

    expect(upsertUserMapping).toHaveBeenCalledWith(
      expect.objectContaining({ workEmail: "alice@example.com" }),
    );
  });

  it("returns 400 when Slack rejects the exchange", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: false, error: "invalid_code" }), { status: 200 }),
      ),
    );
    const res = await slackAuthRoutes.request("/callback?code=c&state=s", {
      headers: { Cookie: `${await cookieFor("alice")}; osw_slack_oauth_state=s` },
    });
    expect(res.status).toBe(400);
    expect(upsertUserMapping).not.toHaveBeenCalled();
  });
});
