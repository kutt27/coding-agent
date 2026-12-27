import { Hono } from "hono";
import { z } from "zod";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import { dispatchAgentRun, getThread, updateThreadMetadata } from "../../services/langgraph.js";

export const planRoutes = new Hono<AppEnv>();

const planUpdateSchema = z.object({
  plan: z.string().nullable().optional(),
  planStatus: z.enum(["draft", "pending_approval", "approved", "rejected"]).optional(),
});

const decisionSchema = z.object({
  threadId: z.string().min(1),
  decision: z.enum(["approve", "reject"]),
  feedback: z.string().optional(),
});

interface RealThread {
  thread_id: string;
  metadata: Record<string, unknown> | null;
}

function isRealThread(thread: unknown): thread is RealThread {
  return Boolean(
    thread &&
      typeof thread === "object" &&
      typeof (thread as { thread_id?: unknown }).thread_id === "string",
  );
}

function planStateFromMetadata(metadata: Record<string, unknown> | null) {
  const meta = metadata ?? {};
  return {
    planMode: meta.plan_mode === true,
    planStatus: typeof meta.plan_status === "string" ? meta.plan_status : null,
    plan: typeof meta.plan === "string" ? meta.plan : null,
  };
}

planRoutes.get("/threads/:threadId/plan", requireSession, async (c) => {
  const { threadId } = c.req.param();
  const thread = await getThread(threadId);
  if (!isRealThread(thread)) {
    return c.json({ error: "Thread not found" }, 404);
  }
  return c.json(planStateFromMetadata(thread.metadata));
});

planRoutes.put("/threads/:threadId/plan", requireSession, async (c) => {
  const { threadId } = c.req.param();

  const body = await c.req.json().catch(() => null);
  const parsed = planUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid plan payload", issues: parsed.error.issues }, 400);
  }

  const thread = await getThread(threadId);
  if (!isRealThread(thread)) {
    return c.json({ error: "Thread not found" }, 404);
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.plan !== undefined) {
    updates.plan = parsed.data.plan;
  }
  if (parsed.data.planStatus !== undefined) {
    updates.plan_status = parsed.data.planStatus;
  }
  await updateThreadMetadata(threadId, updates);

  return c.json(planStateFromMetadata({ ...(thread.metadata ?? {}), ...updates }));
});

planRoutes.post("/workflow-approvals/decide", requireSession, async (c) => {
  const session = c.get("session");

  const body = await c.req.json().catch(() => null);
  const parsed = decisionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid decision payload", issues: parsed.error.issues }, 400);
  }

  const { threadId, decision, feedback } = parsed.data;
  const thread = await getThread(threadId);
  if (!isRealThread(thread)) {
    return c.json({ error: "Thread not found" }, 404);
  }

  const approved = decision === "approve";
  await updateThreadMetadata(threadId, {
    workflow_approval_status: decision,
    plan_status: approved ? "approved" : "rejected",
  });

  const content = approved
    ? "Workflow approved. Continue."
    : `Workflow rejected.${feedback ? ` Feedback: ${feedback}` : ""}`;

  await dispatchAgentRun({
    threadId,
    source: "dashboard",
    input: { messages: [{ role: "user", content }] },
    config: {
      configurable: {
        source: "dashboard",
        github_login: session.sub,
      },
    },
  });

  return c.json({ ok: true, decision });
});
