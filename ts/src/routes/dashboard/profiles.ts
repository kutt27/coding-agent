import { Hono } from "hono";
import { profileUpdateSchema } from "@open-swe/shared";
import { getProfile, upsertProfile } from "../../db/queries/profiles.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";

export const profileRoutes = new Hono<AppEnv>();

profileRoutes.get("/profile", requireSession, async (c) => {
  const session = c.get("session");
  const profile = (await getProfile(session.sub)) ?? (await upsertProfile(session.sub, {}));
  return c.json(profile);
});

profileRoutes.put("/profile", requireSession, async (c) => {
  const session = c.get("session");

  const body = await c.req.json().catch(() => null);
  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid profile payload", issues: parsed.error.issues }, 400);
  }

  const profile = await upsertProfile(session.sub, parsed.data);
  return c.json(profile);
});
