import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { env } from "../../config/env.js";
import { upsertUser } from "../../db/queries/users.js";
import { encryptToken } from "../../services/encryption.js";
import {
  exchangeGithubCode,
  fetchGithubUser,
  parseExpiry,
} from "../../services/github-auth.js";
import {
  OAUTH_STATE_COOKIE,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  signSession,
} from "../../services/session.js";

export const githubAuthRoutes = new Hono();

const STATE_COOKIE_PATH = "/dashboard/api/auth";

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

githubAuthRoutes.get("/login", (c) => {
  const state = crypto.randomUUID().replaceAll("-", "");
  setCookie(c, OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: isSecure(),
    sameSite: "Lax",
    maxAge: 600,
    path: STATE_COOKIE_PATH,
  });

  const redirectUri = `${apiBaseUrl()}/dashboard/api/auth/callback`;
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", env.GITHUB_APP_CLIENT_ID);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);

  return c.redirect(url.toString());
});

githubAuthRoutes.get("/callback", async (c) => {
  const { code, state } = c.req.query();
  const cookieState = getCookie(c, OAUTH_STATE_COOKIE);

  if (!code || !state || !cookieState || !safeEqual(state, cookieState)) {
    return c.json({ error: "Invalid OAuth state" }, 400);
  }

  const tokenData = await exchangeGithubCode(code);
  const user = await fetchGithubUser(tokenData.access_token);

  await upsertUser({
    login: user.login,
    email: user.email,
    avatarUrl: user.avatarUrl,
    encryptedGhToken: encryptToken(tokenData.access_token),
    encryptedGhRefreshToken: tokenData.refresh_token
      ? encryptToken(tokenData.refresh_token)
      : null,
    tokenExpiresAt: parseExpiry(tokenData.expires_in),
    refreshTokenExpiresAt: parseExpiry(tokenData.refresh_token_expires_in),
  });

  const session = await signSession({
    sub: user.login,
    email: user.email,
    avatar_url: user.avatarUrl,
  });

  setCookie(c, SESSION_COOKIE, session, {
    httpOnly: true,
    secure: isSecure(),
    sameSite: "Lax",
    maxAge: SESSION_TTL_SECONDS,
    path: "/",
  });
  deleteCookie(c, OAUTH_STATE_COOKIE, { path: STATE_COOKIE_PATH });

  return c.redirect(env.DASHBOARD_BASE_URL);
});

githubAuthRoutes.post("/logout", (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ ok: true });
});
