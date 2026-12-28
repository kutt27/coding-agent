import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { env } from "../../config/env.js";
import { saveUserCredential } from "../../db/queries/credentials.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import { encryptJson } from "../../services/encryption.js";

export const notionAuthRoutes = new Hono<AppEnv>();

const STATE_COOKIE = "osw_notion_oauth_state";
const STATE_PATH = "/dashboard/api/notion";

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

interface NotionTokenResponse {
  access_token?: string;
  workspace_id?: string;
  workspace_name?: string;
  bot_id?: string;
  error?: string;
}

notionAuthRoutes.get("/login", requireSession, (c) => {
  if (!env.NOTION_CLIENT_ID || !env.NOTION_CLIENT_SECRET) {
    return c.json({ error: "Notion OAuth is not configured" }, 503);
  }

  const state = crypto.randomUUID().replaceAll("-", "");
  setCookie(c, STATE_COOKIE, state, {
    httpOnly: true,
    secure: isSecure(),
    sameSite: "Lax",
    maxAge: 600,
    path: STATE_PATH,
  });

  const url = new URL("https://api.notion.com/v1/oauth/authorize");
  url.searchParams.set("client_id", env.NOTION_CLIENT_ID);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("owner", "user");
  url.searchParams.set("redirect_uri", `${apiBaseUrl()}/dashboard/api/notion/callback`);
  url.searchParams.set("state", state);

  return c.redirect(url.toString());
});

notionAuthRoutes.get("/callback", requireSession, async (c) => {
  const { code, state } = c.req.query();
  const cookieState = getCookie(c, STATE_COOKIE);
  if (!code || !state || !cookieState || !safeEqual(state, cookieState)) {
    return c.json({ error: "Invalid OAuth state" }, 400);
  }
  if (!env.NOTION_CLIENT_ID || !env.NOTION_CLIENT_SECRET) {
    return c.json({ error: "Notion OAuth is not configured" }, 503);
  }

  const basicAuth = Buffer.from(
    `${env.NOTION_CLIENT_ID}:${env.NOTION_CLIENT_SECRET}`,
  ).toString("base64");

  const res = await fetch("https://api.notion.com/v1/oauth/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      grant_type: "authorization_code",
      code,
      redirect_uri: `${apiBaseUrl()}/dashboard/api/notion/callback`,
    }),
  });
  const data = (await res.json()) as NotionTokenResponse;
  if (!res.ok || !data.access_token) {
    return c.json({ error: data.error ?? "Notion OAuth failed" }, 400);
  }

  await saveUserCredential(
    c.get("session").sub,
    "notion",
    encryptJson({
      accessToken: data.access_token,
      workspaceId: data.workspace_id ?? null,
      workspaceName: data.workspace_name ?? null,
      botId: data.bot_id ?? null,
    }),
  );

  deleteCookie(c, STATE_COOKIE, { path: STATE_PATH });
  return c.redirect(env.DASHBOARD_BASE_URL);
});
