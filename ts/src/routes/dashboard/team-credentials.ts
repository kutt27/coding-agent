import { Hono } from "hono";
import { z } from "zod";
import {
  deleteTeamCredential,
  getTeamCredential,
  saveTeamCredential,
  toTeamCredentialStatus,
} from "../../db/queries/credentials.js";
import { requireAdmin } from "../../middleware/admin.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import { encryptJson } from "../../services/encryption.js";

export const teamCredentialRoutes = new Hono<AppEnv>();

teamCredentialRoutes.use("*", requireSession, requireAdmin);

const datadogSchema = z.object({
  apiKey: z.string().min(1),
  appKey: z.string().min(1),
  site: z.string().optional(),
});

const langsmithSchema = z.object({
  apiKey: z.string().min(1),
});

teamCredentialRoutes.get("/team-credentials", async (c) => {
  const [datadog, langsmith] = await Promise.all([
    getTeamCredential("datadog"),
    getTeamCredential("langsmith"),
  ]);
  return c.json([
    toTeamCredentialStatus("datadog", datadog),
    toTeamCredentialStatus("langsmith", langsmith),
  ]);
});

teamCredentialRoutes.put("/team-credentials/datadog", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = datadogSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid Datadog credentials", issues: parsed.error.issues }, 400);
  }

  await saveTeamCredential("datadog", encryptJson(parsed.data));
  return c.json({ id: "datadog", connected: true });
});

teamCredentialRoutes.delete("/team-credentials/datadog", async (c) => {
  await deleteTeamCredential("datadog");
  return c.json({ id: "datadog", connected: false });
});

teamCredentialRoutes.put("/team-credentials/langsmith", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = langsmithSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid LangSmith credentials", issues: parsed.error.issues }, 400);
  }

  await saveTeamCredential("langsmith", encryptJson(parsed.data));
  return c.json({ id: "langsmith", connected: true });
});

teamCredentialRoutes.delete("/team-credentials/langsmith", async (c) => {
  await deleteTeamCredential("langsmith");
  return c.json({ id: "langsmith", connected: false });
});
