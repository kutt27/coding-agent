import { and, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { userCredentials } from "../schema.js";

export type CredentialProvider = "currents" | "notion";

export interface CredentialStatus {
  provider: CredentialProvider;
  connected: boolean;
  updatedAt: string | null;
}

type UserCredentialRow = typeof userCredentials.$inferSelect;

export function toCredentialStatus(
  provider: CredentialProvider,
  row: UserCredentialRow | null,
): CredentialStatus {
  return {
    provider,
    connected: row?.connected ?? false,
    updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

export async function getUserCredential(
  login: string,
  provider: CredentialProvider,
): Promise<UserCredentialRow | null> {
  const db = getDb();
  const rows = await db
    .select()
    .from(userCredentials)
    .where(and(eq(userCredentials.login, login), eq(userCredentials.provider, provider)))
    .limit(1);
  return rows[0] ?? null;
}

export async function saveUserCredential(
  login: string,
  provider: CredentialProvider,
  encryptedConfig: string,
): Promise<void> {
  const db = getDb();
  await db
    .insert(userCredentials)
    .values({ login, provider, encryptedConfig, connected: true })
    .onConflictDoUpdate({
      target: [userCredentials.login, userCredentials.provider],
      set: { encryptedConfig, connected: true, updatedAt: new Date() },
    });
}

export async function deleteUserCredential(
  login: string,
  provider: CredentialProvider,
): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .delete(userCredentials)
    .where(and(eq(userCredentials.login, login), eq(userCredentials.provider, provider)))
    .returning();
  return rows.length > 0;
}
