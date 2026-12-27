import { Hono, type Context } from "hono";
import { z } from "zod";
import {
  deleteUserCredential,
  getUserCredential,
  saveUserCredential,
  toCredentialStatus,
  type CredentialProvider,
} from "../../db/queries/credentials.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import { encryptJson } from "../../services/encryption.js";

export const credentialRoutes = new Hono<AppEnv>();

const currentsSchema = z.object({
  apiKey: z.string().min(1),
});

function statusRoute(provider: CredentialProvider) {
  return async (c: Context<AppEnv>) => {
    const row = await getUserCredential(c.get("session").sub, provider);
    return c.json(toCredentialStatus(provider, row));
  };
}

credentialRoutes.get("/my-credentials/currents", requireSession, statusRoute("currents"));
credentialRoutes.get("/my-credentials/notion", requireSession, statusRoute("notion"));

credentialRoutes.put("/my-credentials/currents", requireSession, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = currentsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid Currents credentials", issues: parsed.error.issues }, 400);
  }

  await saveUserCredential(c.get("session").sub, "currents", encryptJson(parsed.data));
  return c.json({ provider: "currents", connected: true });
});

credentialRoutes.delete("/my-credentials/currents", requireSession, async (c) => {
  await deleteUserCredential(c.get("session").sub, "currents");
  return c.json({ provider: "currents", connected: false });
});

credentialRoutes.delete("/my-credentials/notion", requireSession, async (c) => {
  await deleteUserCredential(c.get("session").sub, "notion");
  return c.json({ provider: "notion", connected: false });
});
