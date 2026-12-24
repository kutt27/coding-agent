import { Hono } from "hono";
import type { SessionUser } from "@open-swe/shared";
import { isConfiguredAdmin } from "../../middleware/admin.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";

export const meRoutes = new Hono<AppEnv>();

meRoutes.get("/me", requireSession, (c) => {
  const session = c.get("session");
  const user: SessionUser = {
    login: session.sub,
    email: session.email,
    avatarUrl: session.avatar_url,
    isAdmin: isConfiguredAdmin(session.sub),
  };
  return c.json(user);
});
