import { eq, sql } from "drizzle-orm";
import type { UserMapping } from "@open-swe/shared";
import { getDb } from "../client.js";
import { userMappings } from "../schema.js";

type UserMappingRow = typeof userMappings.$inferSelect;

export function toUserMapping(row: UserMappingRow): UserMapping {
  return {
    githubLogin: row.githubLogin,
    workEmail: row.workEmail,
    slackUserId: row.slackUserId,
    source: row.source,
    status: row.status ?? "active",
    createdAt: (row.createdAt ?? new Date()).toISOString(),
    updatedAt: (row.updatedAt ?? new Date()).toISOString(),
  };
}

export async function listUserMappings(): Promise<UserMapping[]> {
  const db = getDb();
  const rows = await db.select().from(userMappings);
  return rows.map(toUserMapping);
}

export async function deleteUserMapping(githubLogin: string): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .delete(userMappings)
    .where(eq(userMappings.githubLogin, githubLogin))
    .returning();
  return rows.length > 0;
}

export interface UpsertMappingInput {
  githubLogin: string;
  slackUserId: string;
  workEmail: string | null;
  source: string;
  status?: string;
}

export async function upsertUserMapping(input: UpsertMappingInput): Promise<void> {
  const db = getDb();
  const status = input.status ?? "active";
  await db
    .insert(userMappings)
    .values({
      githubLogin: input.githubLogin,
      slackUserId: input.slackUserId,
      workEmail: input.workEmail,
      source: input.source,
      status,
    })
    .onConflictDoUpdate({
      target: userMappings.githubLogin,
      set: {
        slackUserId: input.slackUserId,
        workEmail: input.workEmail,
        source: input.source,
        status,
        updatedAt: new Date(),
      },
    });
}

export async function getMappingBySlackUser(slackUserId: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(userMappings)
    .where(eq(userMappings.slackUserId, slackUserId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getMappingByGithubLogin(githubLogin: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(userMappings)
    .where(eq(userMappings.githubLogin, githubLogin))
    .limit(1);
  return rows[0] ?? null;
}

export async function getMappingByEmail(email: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(userMappings)
    .where(sql`lower(${userMappings.workEmail}) = ${email.toLowerCase()}`)
    .limit(1);
  return rows[0] ?? null;
}
