import { eq } from "drizzle-orm";
import type { ReviewStyle, ReviewStyleStatus } from "@open-swe/shared";
import { getDb } from "../client.js";
import { reviewStyles } from "../schema.js";

type ReviewStyleRow = typeof reviewStyles.$inferSelect;

export function toReviewStyle(row: ReviewStyleRow): ReviewStyle {
  return {
    fullName: row.fullName,
    customPrompt: row.customPrompt,
    analysisSummary: row.analysisSummary,
    status: (row.status ?? "pending") as ReviewStyleStatus,
    topReviewers: row.topReviewers ?? [],
    prsSampled: row.prsSampled,
    reviewsSampled: row.reviewsSampled,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
    updatedAt: (row.updatedAt ?? new Date()).toISOString(),
  };
}

export async function listReviewStyles(): Promise<ReviewStyle[]> {
  const db = getDb();
  const rows = await db.select().from(reviewStyles);
  return rows.map(toReviewStyle);
}

export async function getReviewStyle(fullName: string): Promise<ReviewStyle | null> {
  const db = getDb();
  const rows = await db
    .select()
    .from(reviewStyles)
    .where(eq(reviewStyles.fullName, fullName))
    .limit(1);
  return rows[0] ? toReviewStyle(rows[0]) : null;
}

export async function createReviewStyle(
  fullName: string,
  customPrompt: string | null = null,
): Promise<ReviewStyle | null> {
  const db = getDb();
  const rows = await db
    .insert(reviewStyles)
    .values({ fullName, customPrompt, status: "pending" })
    .onConflictDoNothing()
    .returning();
  return rows[0] ? toReviewStyle(rows[0]) : null;
}

export async function updateReviewStyle(
  fullName: string,
  updates: { customPrompt?: string | null },
): Promise<ReviewStyle | null> {
  const db = getDb();
  const rows = await db
    .update(reviewStyles)
    .set({ ...updates, updatedAt: new Date() })
    .where(eq(reviewStyles.fullName, fullName))
    .returning();
  return rows[0] ? toReviewStyle(rows[0]) : null;
}

export async function setReviewStyleStatus(
  fullName: string,
  status: ReviewStyleStatus,
): Promise<ReviewStyle | null> {
  const db = getDb();
  const rows = await db
    .update(reviewStyles)
    .set({ status, updatedAt: new Date() })
    .where(eq(reviewStyles.fullName, fullName))
    .returning();
  return rows[0] ? toReviewStyle(rows[0]) : null;
}

export async function deleteReviewStyle(fullName: string): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .delete(reviewStyles)
    .where(eq(reviewStyles.fullName, fullName))
    .returning();
  return rows.length > 0;
}
