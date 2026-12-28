import { Hono } from "hono";
import { z } from "zod";
import {
  deleteRepoSnapshot,
  getRepoSnapshot,
  listRepoSnapshots,
  upsertRepoSnapshot,
} from "../../db/queries/snapshots.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";

export const snapshotRoutes = new Hono<AppEnv>();

const snapshotSchema = z.object({
  dockerfile: z.string().min(1),
});

snapshotRoutes.get("/repo-snapshots", requireSession, async (c) => {
  return c.json(await listRepoSnapshots());
});

snapshotRoutes.get("/repo-snapshots/:owner/:repo", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const snapshot = await getRepoSnapshot(`${owner}/${repo}`);
  if (!snapshot) {
    return c.json({ error: "Repo snapshot not found" }, 404);
  }
  return c.json(snapshot);
});

snapshotRoutes.put("/repo-snapshots/:owner/:repo", requireSession, async (c) => {
  const session = c.get("session");
  const { owner, repo } = c.req.param();

  const body = await c.req.json().catch(() => null);
  const parsed = snapshotSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid snapshot payload", issues: parsed.error.issues }, 400);
  }

  const snapshot = await upsertRepoSnapshot(
    `${owner}/${repo}`,
    parsed.data.dockerfile,
    session.sub,
  );
  return c.json(snapshot);
});

snapshotRoutes.delete("/repo-snapshots/:owner/:repo", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const deleted = await deleteRepoSnapshot(`${owner}/${repo}`);
  if (!deleted) {
    return c.json({ error: "Repo snapshot not found" }, 404);
  }
  return c.json({ ok: true });
});
