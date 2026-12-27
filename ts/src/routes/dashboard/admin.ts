import { Hono } from "hono";
import { deleteUserMapping, listUserMappings } from "../../db/queries/mappings.js";
import { requireAdmin } from "../../middleware/admin.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import { cancelRun, listRuns } from "../../services/langgraph.js";

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use("*", requireSession, requireAdmin);

adminRoutes.get("/user-mappings", async (c) => {
  return c.json(await listUserMappings());
});

adminRoutes.delete("/user-mappings/:login", async (c) => {
  const { login } = c.req.param();
  const deleted = await deleteUserMapping(login);
  if (!deleted) {
    return c.json({ error: "User mapping not found" }, 404);
  }
  return c.json({ ok: true });
});

adminRoutes.get("/evals/reviewer", (c) => {
  return c.json({ status: "idle", latestRun: null });
});

adminRoutes.post("/threads/:id/cancel", async (c) => {
  const { id } = c.req.param();
  const runs = await listRuns(id);
  const active = runs.filter((run) => run.status === "pending" || run.status === "running");

  for (const run of active) {
    await cancelRun(id, run.run_id);
  }

  return c.json({ cancelled: active.map((run) => run.run_id) });
});
