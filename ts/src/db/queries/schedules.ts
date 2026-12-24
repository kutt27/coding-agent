import { eq } from "drizzle-orm";
import type { RepoConfig, Schedule } from "@open-swe/shared";
import { getDb } from "../client.js";
import { schedules } from "../schema.js";

type ScheduleRow = typeof schedules.$inferSelect;

export interface CreateScheduleInput {
  id: string;
  createdBy: string;
  cron: string;
  task: string;
  repoConfig: RepoConfig | null;
  configurable: Record<string, unknown> | null;
  enabled: boolean;
}

export interface UpdateScheduleInput {
  cron?: string;
  task?: string;
  repoConfig?: RepoConfig | null;
  configurable?: Record<string, unknown> | null;
  enabled?: boolean;
}

export function toSchedule(row: ScheduleRow): Schedule {
  return {
    id: row.id,
    createdBy: row.createdBy ?? "",
    cron: row.cron,
    task: row.task,
    repoConfig: (row.repoConfig as RepoConfig | null) ?? null,
    enabled: row.enabled ?? true,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
    updatedAt: (row.updatedAt ?? new Date()).toISOString(),
  };
}

export async function listSchedules(): Promise<Schedule[]> {
  const db = getDb();
  const rows = await db.select().from(schedules);
  return rows.map(toSchedule);
}

export async function getSchedule(id: string): Promise<Schedule | null> {
  const db = getDb();
  const rows = await db.select().from(schedules).where(eq(schedules.id, id)).limit(1);
  return rows[0] ? toSchedule(rows[0]) : null;
}

export async function createSchedule(input: CreateScheduleInput): Promise<Schedule> {
  const db = getDb();
  const rows = await db.insert(schedules).values(input).returning();
  const row = rows[0];
  if (!row) {
    throw new Error("Failed to create schedule");
  }
  return toSchedule(row);
}

export async function updateSchedule(
  id: string,
  updates: UpdateScheduleInput,
): Promise<Schedule | null> {
  const db = getDb();
  const rows = await db
    .update(schedules)
    .set({ ...updates, updatedAt: new Date() })
    .where(eq(schedules.id, id))
    .returning();
  return rows[0] ? toSchedule(rows[0]) : null;
}

export async function deleteSchedule(id: string): Promise<boolean> {
  const db = getDb();
  const rows = await db.delete(schedules).where(eq(schedules.id, id)).returning();
  return rows.length > 0;
}
