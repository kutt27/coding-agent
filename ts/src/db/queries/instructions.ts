import { eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { agentInstructions } from "../schema.js";

type AgentInstructionsRow = typeof agentInstructions.$inferSelect;

export interface AgentInstructions {
  fullName: string;
  instructions: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toAgentInstructions(row: AgentInstructionsRow): AgentInstructions {
  return {
    fullName: row.fullName,
    instructions: row.instructions,
    createdBy: row.createdBy,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
    updatedAt: (row.updatedAt ?? new Date()).toISOString(),
  };
}

export async function listAgentInstructions(): Promise<AgentInstructions[]> {
  const db = getDb();
  const rows = await db.select().from(agentInstructions);
  return rows.map(toAgentInstructions);
}

export async function getAgentInstructions(fullName: string): Promise<AgentInstructions | null> {
  const db = getDb();
  const rows = await db
    .select()
    .from(agentInstructions)
    .where(eq(agentInstructions.fullName, fullName))
    .limit(1);
  return rows[0] ? toAgentInstructions(rows[0]) : null;
}

export async function createAgentInstructions(
  fullName: string,
  instructions: string,
  createdBy: string,
): Promise<AgentInstructions | null> {
  const db = getDb();
  const rows = await db
    .insert(agentInstructions)
    .values({ fullName, instructions, createdBy })
    .onConflictDoNothing()
    .returning();
  return rows[0] ? toAgentInstructions(rows[0]) : null;
}

export async function updateAgentInstructions(
  fullName: string,
  instructions: string,
): Promise<AgentInstructions | null> {
  const db = getDb();
  const rows = await db
    .update(agentInstructions)
    .set({ instructions, updatedAt: new Date() })
    .where(eq(agentInstructions.fullName, fullName))
    .returning();
  return rows[0] ? toAgentInstructions(rows[0]) : null;
}

export async function deleteAgentInstructions(fullName: string): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .delete(agentInstructions)
    .where(eq(agentInstructions.fullName, fullName))
    .returning();
  return rows.length > 0;
}
