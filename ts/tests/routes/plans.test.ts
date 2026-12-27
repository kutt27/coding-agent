import { beforeEach, describe, expect, it, vi } from "vitest";

const { getThread, updateThreadMetadata, dispatchAgentRun } = vi.hoisted(() => ({
  getThread: vi.fn(),
  updateThreadMetadata: vi.fn(),
  dispatchAgentRun: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));
vi.mock("../../src/services/langgraph.js", () => ({
  getThread,
  updateThreadMetadata,
  dispatchAgentRun,
}));

import { planRoutes } from "../../src/routes/dashboard/plans.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  updateThreadMetadata.mockResolvedValue(undefined);
  dispatchAgentRun.mockResolvedValue({ run_id: "r1" });
});

describe("thread plan store", () => {
  it("requires a session", async () => {
    const res = await planRoutes.request("/threads/t1/plan");
    expect(res.status).toBe(401);
  });

  it("returns plan state from thread metadata", async () => {
    getThread.mockResolvedValue({
      thread_id: "t1",
      metadata: { plan_mode: true, plan_status: "pending_approval", plan: "1. Do things" },
    });
    const res = await planRoutes.request("/threads/t1/plan", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      planMode: true,
      planStatus: "pending_approval",
      plan: "1. Do things",
    });
  });

  it("returns defaults for sparse metadata and 404 for missing threads", async () => {
    getThread.mockResolvedValue({ thread_id: "t1", metadata: null });
    const sparse = await planRoutes.request("/threads/t1/plan", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(await sparse.json()).toEqual({ planMode: false, planStatus: null, plan: null });

    getThread.mockResolvedValue({ detail: "not found" });
    const missing = await planRoutes.request("/threads/missing/plan", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(missing.status).toBe(404);
  });

  it("updates plan text and status", async () => {
    getThread.mockResolvedValue({ thread_id: "t1", metadata: { plan_mode: true } });
    const res = await planRoutes.request("/threads/t1/plan", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ plan: "New plan", planStatus: "pending_approval" }),
    });
    expect(res.status).toBe(200);
    expect(updateThreadMetadata).toHaveBeenCalledWith("t1", {
      plan: "New plan",
      plan_status: "pending_approval",
    });
    expect(await res.json()).toEqual({
      planMode: true,
      planStatus: "pending_approval",
      plan: "New plan",
    });
  });

  it("rejects invalid plan updates", async () => {
    const res = await planRoutes.request("/threads/t1/plan", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ planStatus: "bogus" }),
    });
    expect(res.status).toBe(400);
    expect(updateThreadMetadata).not.toHaveBeenCalled();
  });
});

describe("POST /workflow-approvals/decide", () => {
  it("records approval and resumes the agent", async () => {
    getThread.mockResolvedValue({ thread_id: "t1", metadata: {} });

    const res = await planRoutes.request("/workflow-approvals/decide", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: "t1", decision: "approve" }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, decision: "approve" });
    expect(updateThreadMetadata).toHaveBeenCalledWith("t1", {
      workflow_approval_status: "approve",
      plan_status: "approved",
    });
    expect(dispatchAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({
        threadId: "t1",
        source: "dashboard",
        input: { messages: [{ role: "user", content: "Workflow approved. Continue." }] },
      }),
    );
  });

  it("records rejection with feedback", async () => {
    getThread.mockResolvedValue({ thread_id: "t1", metadata: {} });

    const res = await planRoutes.request("/workflow-approvals/decide", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: "t1", decision: "reject", feedback: "Use a smaller change" }),
    });

    expect(res.status).toBe(200);
    expect(updateThreadMetadata).toHaveBeenCalledWith("t1", {
      workflow_approval_status: "reject",
      plan_status: "rejected",
    });
    const content = dispatchAgentRun.mock.calls[0]![0].input.messages[0].content as string;
    expect(content).toContain("Workflow rejected.");
    expect(content).toContain("Use a smaller change");
  });

  it("validates payloads and reports missing threads", async () => {
    const invalid = await planRoutes.request("/workflow-approvals/decide", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: "t1", decision: "maybe" }),
    });
    expect(invalid.status).toBe(400);

    getThread.mockResolvedValue({ detail: "not found" });
    const missing = await planRoutes.request("/workflow-approvals/decide", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: "missing", decision: "approve" }),
    });
    expect(missing.status).toBe(404);
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });
});
