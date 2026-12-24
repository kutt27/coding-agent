import { Hono } from "hono";
import { teamSettingsUpdateSchema } from "@open-swe/shared";
import { getTeamSettings, updateTeamSettings } from "../../db/queries/settings.js";
import { requireAdmin } from "../../middleware/admin.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";

export const teamSettingsRoutes = new Hono<AppEnv>();

teamSettingsRoutes.get("/team-settings", requireSession, async (c) => {
  return c.json(await getTeamSettings());
});

teamSettingsRoutes.put("/team-settings", requireSession, requireAdmin, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = teamSettingsUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid team settings payload", issues: parsed.error.issues }, 400);
  }

  return c.json(await updateTeamSettings(parsed.data));
});
