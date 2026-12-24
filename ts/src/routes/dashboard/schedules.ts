import { Hono } from "hono";
import { nanoid } from "nanoid";
import { z } from "zod";
import {
  createSchedule,
  deleteSchedule,
  listSchedules,
  updateSchedule,
} from "../../db/queries/schedules.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";

export const scheduleRoutes = new Hono<AppEnv>();

const repoConfigSchema = z.object({
  owner: z.string().min(1),
  name: z.string().min(1),
  branch: z.string().optional(),
});

const createScheduleSchema = z.object({
  cron: z.string().min(1),
  task: z.string().min(1),
  repoConfig: repoConfigSchema.nullable().optional(),
  configurable: z.record(z.unknown()).nullable().optional(),
  enabled: z.boolean().optional(),
});

const updateScheduleSchema = z.object({
  cron: z.string().min(1).optional(),
  task: z.string().min(1).optional(),
  repoConfig: repoConfigSchema.nullable().optional(),
  configurable: z.record(z.unknown()).nullable().optional(),
  enabled: z.boolean().optional(),
});

scheduleRoutes.get("/schedules", requireSession, async (c) => {
  return c.json(await listSchedules());
});

scheduleRoutes.post("/schedules", requireSession, async (c) => {
  const session = c.get("session");

  const body = await c.req.json().catch(() => null);
  const parsed = createScheduleSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid schedule payload", issues: parsed.error.issues }, 400);
  }

  const schedule = await createSchedule({
    id: nanoid(),
    createdBy: session.sub,
    cron: parsed.data.cron,
    task: parsed.data.task,
    repoConfig: parsed.data.repoConfig ?? null,
    configurable: parsed.data.configurable ?? null,
    enabled: parsed.data.enabled ?? true,
  });
  return c.json(schedule, 201);
});

scheduleRoutes.patch("/schedules/:id", requireSession, async (c) => {
  const { id } = c.req.param();

  const body = await c.req.json().catch(() => null);
  const parsed = updateScheduleSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid schedule payload", issues: parsed.error.issues }, 400);
  }

  const updated = await updateSchedule(id, parsed.data);
  if (!updated) {
    return c.json({ error: "Schedule not found" }, 404);
  }
  return c.json(updated);
});

scheduleRoutes.delete("/schedules/:id", requireSession, async (c) => {
  const { id } = c.req.param();
  const deleted = await deleteSchedule(id);
  if (!deleted) {
    return c.json({ error: "Schedule not found" }, 404);
  }
  return c.json({ ok: true });
});
