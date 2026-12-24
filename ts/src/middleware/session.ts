import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { SESSION_COOKIE, verifySession, type SessionPayload } from "../services/session.js";

export type AppEnv = {
  Variables: {
    session: SessionPayload;
  };
};

export const requireSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) {
    return c.json({ error: "Not authenticated" }, 401);
  }

  const session = await verifySession(token);
  if (!session) {
    return c.json({ error: "Invalid session" }, 401);
  }

  c.set("session", session);
  await next();
};
