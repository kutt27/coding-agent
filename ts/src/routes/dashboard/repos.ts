import { Hono } from "hono";
import { z } from "zod";
import { repoFullNameSchema } from "@open-swe/shared";
import { getMappingByGithubLogin, toUserMapping } from "../../db/queries/mappings.js";
import {
  listEnabledReviewRepos,
  setEnabledReviewRepo,
} from "../../db/queries/settings.js";
import { requireAdmin } from "../../middleware/admin.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import { listInstallationRepos } from "../../services/github.js";

export const repoRoutes = new Hono<AppEnv>();

const enabledRepoSchema = z.object({
  fullName: repoFullNameSchema,
  enabled: z.boolean(),
});

repoRoutes.get("/repos", requireSession, async (c) => {
  return c.json(await listInstallationRepos());
});

repoRoutes.get("/my-mapping", requireSession, async (c) => {
  const row = await getMappingByGithubLogin(c.get("session").sub);
  return c.json(row ? toUserMapping(row) : null);
});

repoRoutes.get("/enabled-review-repos", requireSession, async (c) => {
  return c.json(await listEnabledReviewRepos());
});

repoRoutes.put("/enabled-review-repos", requireSession, requireAdmin, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = enabledRepoSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid payload", issues: parsed.error.issues }, 400);
  }

  return c.json(await setEnabledReviewRepo(parsed.data.fullName, parsed.data.enabled));
});
