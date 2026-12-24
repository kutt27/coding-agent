import type { MiddlewareHandler } from "hono";
import { env } from "../config/env.js";
import type { AppEnv } from "./session.js";

export function isConfiguredAdmin(login: string): boolean {
  const admins = env.CONFIGURED_ADMINS.split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(login.toLowerCase());
}

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const session = c.get("session");
  if (!session || !isConfiguredAdmin(session.sub)) {
    return c.json({ error: "Admin access required" }, 403);
  }
  await next();
};
