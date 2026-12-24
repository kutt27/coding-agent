import { eq } from "drizzle-orm";
import type { Profile, ProfileUpdateInput } from "@open-swe/shared";
import { getDb } from "../client.js";
import { profiles } from "../schema.js";

export const DEFAULT_MODEL = "claude-sonnet-4-5";
export const DEFAULT_REASONING_EFFORT = "medium";

type ProfileRow = typeof profiles.$inferSelect;

export function toProfile(row: ProfileRow): Profile {
  return {
    login: row.login,
    defaultModel: row.defaultModel,
    reasoningEffort: row.reasoningEffort,
    defaultSubagentModel: row.defaultSubagentModel,
    subagentReasoningEffort: row.subagentReasoningEffort,
    defaultRepo: row.defaultRepo,
    baseBranch: row.baseBranch,
    branchPrefix: row.branchPrefix,
    autoFixCi: row.autoFixCi ?? true,
    createPrs: row.createPrs ?? false,
    reviewDraftPrs: row.reviewDraftPrs,
    updatedAt: (row.updatedAt ?? new Date()).toISOString(),
  };
}

export async function getProfile(login: string): Promise<Profile | null> {
  const db = getDb();
  const rows = await db.select().from(profiles).where(eq(profiles.login, login)).limit(1);
  const row = rows[0];
  return row ? toProfile(row) : null;
}

export async function upsertProfile(
  login: string,
  updates: ProfileUpdateInput,
): Promise<Profile> {
  const db = getDb();
  const rows = await db
    .insert(profiles)
    .values({
      login,
      defaultModel: updates.defaultModel ?? DEFAULT_MODEL,
      reasoningEffort: updates.reasoningEffort ?? DEFAULT_REASONING_EFFORT,
      ...updates,
    })
    .onConflictDoUpdate({
      target: profiles.login,
      set: { ...updates, updatedAt: new Date() },
    })
    .returning();

  const row = rows[0];
  if (!row) {
    throw new Error(`Failed to upsert profile for ${login}`);
  }
  return toProfile(row);
}
