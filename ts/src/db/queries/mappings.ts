import { eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { userMappings } from "../schema.js";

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
