import { eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { users } from "../schema.js";

export interface UpsertUserInput {
  login: string;
  email: string | null;
  avatarUrl: string | null;
  encryptedGhToken: string;
  encryptedGhRefreshToken: string | null;
  tokenExpiresAt: Date | null;
  refreshTokenExpiresAt: Date | null;
}

export async function upsertUser(input: UpsertUserInput): Promise<void> {
  const db = getDb();
  const { login: _login, ...updatable } = input;
  await db
    .insert(users)
    .values(input)
    .onConflictDoUpdate({
      target: users.login,
      set: { ...updatable, updatedAt: new Date() },
    });
}

export async function getUserByLogin(login: string) {
  const db = getDb();
  const rows = await db.select().from(users).where(eq(users.login, login)).limit(1);
  return rows[0] ?? null;
}
