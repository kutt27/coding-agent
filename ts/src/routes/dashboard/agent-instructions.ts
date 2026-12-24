import { Hono } from "hono";
import { z } from "zod";
import {
  createAgentInstructions,
  deleteAgentInstructions,
  getAgentInstructions,
  listAgentInstructions,
  updateAgentInstructions,
} from "../../db/queries/instructions.js";
import { requireSession, type AppEnv } from "../../middleware/session.js";

export const agentInstructionRoutes = new Hono<AppEnv>();

const instructionsSchema = z.object({
  instructions: z.string().min(1),
});

agentInstructionRoutes.get("/agent-instructions", requireSession, async (c) => {
  return c.json(await listAgentInstructions());
});

agentInstructionRoutes.post("/agent-instructions/:owner/:repo", requireSession, async (c) => {
  const session = c.get("session");
  const { owner, repo } = c.req.param();

  const body = await c.req.json().catch(() => null);
  const parsed = instructionsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid instructions payload", issues: parsed.error.issues }, 400);
  }

  const created = await createAgentInstructions(
    `${owner}/${repo}`,
    parsed.data.instructions,
    session.sub,
  );
  if (!created) {
    return c.json({ error: "Agent instructions already exist" }, 409);
  }
  return c.json(created, 201);
});

agentInstructionRoutes.get("/agent-instructions/:owner/:repo", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const instructions = await getAgentInstructions(`${owner}/${repo}`);
  if (!instructions) {
    return c.json({ error: "Agent instructions not found" }, 404);
  }
  return c.json(instructions);
});

agentInstructionRoutes.put("/agent-instructions/:owner/:repo", requireSession, async (c) => {
  const { owner, repo } = c.req.param();

  const body = await c.req.json().catch(() => null);
  const parsed = instructionsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid instructions payload", issues: parsed.error.issues }, 400);
  }

  const updated = await updateAgentInstructions(`${owner}/${repo}`, parsed.data.instructions);
  if (!updated) {
    return c.json({ error: "Agent instructions not found" }, 404);
  }
  return c.json(updated);
});

agentInstructionRoutes.delete("/agent-instructions/:owner/:repo", requireSession, async (c) => {
  const { owner, repo } = c.req.param();
  const deleted = await deleteAgentInstructions(`${owner}/${repo}`);
  if (!deleted) {
    return c.json({ error: "Agent instructions not found" }, 404);
  }
  return c.json({ ok: true });
});
