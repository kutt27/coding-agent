import { eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { repoSnapshots } from "../schema.js";

type RepoSnapshotRow = typeof repoSnapshots.$inferSelect;

export interface RepoSnapshot {
  fullName: string;
  dockerfile: string | null;
  status: string;
  snapshotId: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toRepoSnapshot(row: RepoSnapshotRow): RepoSnapshot {
  return {
    fullName: row.fullName,
    dockerfile: row.dockerfile,
    status: row.status ?? "pending",
    snapshotId: row.snapshotId,
    createdBy: row.createdBy,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
    updatedAt: (row.updatedAt ?? new Date()).toISOString(),
  };
}

export async function listRepoSnapshots(): Promise<RepoSnapshot[]> {
  const db = getDb();
  const rows = await db.select().from(repoSnapshots);
  return rows.map(toRepoSnapshot);
}

export async function getRepoSnapshot(fullName: string): Promise<RepoSnapshot | null> {
  const db = getDb();
  const rows = await db
    .select()
    .from(repoSnapshots)
    .where(eq(repoSnapshots.fullName, fullName))
    .limit(1);
  return rows[0] ? toRepoSnapshot(rows[0]) : null;
}

export async function upsertRepoSnapshot(
  fullName: string,
  dockerfile: string,
  createdBy: string,
): Promise<RepoSnapshot> {
  const db = getDb();
  const rows = await db
    .insert(repoSnapshots)
    .values({ fullName, dockerfile, status: "pending", createdBy })
    .onConflictDoUpdate({
      target: repoSnapshots.fullName,
      set: { dockerfile, status: "pending", updatedAt: new Date() },
    })
    .returning();

  const row = rows[0];
  if (!row) {
    throw new Error(`Failed to upsert repo snapshot for ${fullName}`);
  }
  return toRepoSnapshot(row);
}

export async function deleteRepoSnapshot(fullName: string): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .delete(repoSnapshots)
    .where(eq(repoSnapshots.fullName, fullName))
    .returning();
  return rows.length > 0;
}
