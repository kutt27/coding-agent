import { eq } from "drizzle-orm";
import type { TeamSettings, TeamSettingsUpdateInput } from "@open-swe/shared";
import { getDb } from "../client.js";
import { enabledReviewRepos, teamSettings } from "../schema.js";

const DEFAULT_ID = "default";

type TeamSettingsRow = typeof teamSettings.$inferSelect;

export function toTeamSettings(row: TeamSettingsRow): TeamSettings {
  return {
    id: row.id,
    reviewDraftPrs: row.reviewDraftPrs,
    prSummaries: row.prSummaries,
    reviewTraceLinks: row.reviewTraceLinks,
    gatewayEnabled: row.gatewayEnabled,
    fableEnabled: row.fableEnabled,
    orgGuidelines: row.orgGuidelines,
    defaultAgentModel: row.defaultAgentModel,
    defaultAgentReasoningEffort: row.defaultAgentReasoningEffort,
    defaultAgentSubagentModel: row.defaultAgentSubagentModel,
    defaultAgentSubagentEffort: row.defaultAgentSubagentEffort,
    defaultRepo: row.defaultRepo,
    defaultReviewerModel: row.defaultReviewerModel,
    defaultReviewerEffort: row.defaultReviewerEffort,
    updatedAt: (row.updatedAt ?? new Date()).toISOString(),
  };
}

export async function getTeamSettings(): Promise<TeamSettings> {
  const db = getDb();
  const rows = await db
    .select()
    .from(teamSettings)
    .where(eq(teamSettings.id, DEFAULT_ID))
    .limit(1);
  const existing = rows[0];
  if (existing) {
    return toTeamSettings(existing);
  }

  const inserted = await db
    .insert(teamSettings)
    .values({ id: DEFAULT_ID })
    .onConflictDoNothing()
    .returning();
  const row = inserted[0];
  if (row) {
    return toTeamSettings(row);
  }

  const retry = await db
    .select()
    .from(teamSettings)
    .where(eq(teamSettings.id, DEFAULT_ID))
    .limit(1);
  if (!retry[0]) {
    throw new Error("Failed to initialize team settings");
  }
  return toTeamSettings(retry[0]);
}

export async function isReviewEnabled(fullName: string): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .select()
    .from(enabledReviewRepos)
    .where(eq(enabledReviewRepos.fullName, fullName))
    .limit(1);
  return rows[0]?.enabled ?? false;
}

export async function updateTeamSettings(
  updates: TeamSettingsUpdateInput,
): Promise<TeamSettings> {
  const db = getDb();
  const rows = await db
    .insert(teamSettings)
    .values({ id: DEFAULT_ID, ...updates })
    .onConflictDoUpdate({
      target: teamSettings.id,
      set: { ...updates, updatedAt: new Date() },
    })
    .returning();

  const row = rows[0];
  if (!row) {
    throw new Error("Failed to update team settings");
  }
  return toTeamSettings(row);
}
