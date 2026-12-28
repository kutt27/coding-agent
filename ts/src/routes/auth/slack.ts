import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { env } from "../../config/env.js";
import { upsertUserMapping } from "../../db/queries/mappings.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import { getSlackClient } from "../../services/slack.js";

export const slackAuthRoutes = new Hono<AppEnv>();

const STATE_COOKIE = "osw_slack_oauth_state";
const STATE_PATH = "/dashboard/api/slack";

function apiBaseUrl(): string {
  return env.DASHBOARD_API_BASE_URL ?? `http://localhost:${env.PORT}`;
}

function isSecure(): boolean {
  return apiBaseUrl().startsWith("https");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

interface SlackOauthResponse {
  ok?: boolean;
  error?: string;
  authed_user?: { id?: string };
}

slackAuthRoutes.get("/login", requireSession, (c) => {
  if (!env.SLACK_CLIENT_ID || !env.SLACK_CLIENT_SECRET) {
    return c.json({ error: "Slack OAuth is not configured" }, 503);
  }

  const state = crypto.randomUUID().replaceAll("-", "");
  setCookie(c, STATE_COOKIE, state, {
    httpOnly: true,
    secure: isSecure(),
    sameSite: "Lax",
    maxAge: 600,
    path: STATE_PATH,
  });

  const url = new URL("https://slack.com/oauth/v2/authorize");
  url.searchParams.set("client_id", env.SLACK_CLIENT_ID);
  url.searchParams.set("scope", "identify,email");
  url.searchParams.set("redirect_uri", `${apiBaseUrl()}/dashboard/api/slack/callback`);
  url.searchParams.set("state", state);

  return c.redirect(url.toString());
});

slackAuthRoutes.get("/callback", requireSession, async (c) => {
  const { code, state } = c.req.query();
  const cookieState = getCookie(c, STATE_COOKIE);
  if (!code || !state || !cookieState || !safeEqual(state, cookieState)) {
    return c.json({ error: "Invalid OAuth state" }, 400);
  }
  if (!env.SLACK_CLIENT_ID || !env.SLACK_CLIENT_SECRET) {
    return c.json({ error: "Slack OAuth is not configured" }, 503);
  }

  const res = await fetch("https://slack.com/api/oauth.v2.access", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.SLACK_CLIENT_ID,
      client_secret: env.SLACK_CLIENT_SECRET,
      code,
      redirect_uri: `${apiBaseUrl()}/dashboard/api/slack/callback`,
    }),
  });
  const data = (await res.json()) as SlackOauthResponse;
  if (!data.ok || !data.authed_user?.id) {
    return c.json({ error: data.error ?? "Slack OAuth failed" }, 400);
  }

  const session = c.get("session");
  let email = session.email;
  try {
    const info = await getSlackClient().users.info({ user: data.authed_user.id });
    const profileEmail = info.user?.profile?.email;
    if (typeof profileEmail === "string") {
      email = profileEmail;
    }
  } catch {
    // Keep the session email if Slack profile lookup fails.
  }

  await upsertUserMapping({
    githubLogin: session.sub,
    slackUserId: data.authed_user.id,
    workEmail: email,
    source: "slack_oauth",
    status: "active",
  });

  deleteCookie(c, STATE_COOKIE, { path: STATE_PATH });
  return c.redirect(env.DASHBOARD_BASE_URL);
});
