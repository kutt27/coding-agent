import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  listReviewStyles,
  getReviewStyle,
  createReviewStyle,
  updateReviewStyle,
  setReviewStyleStatus,
  deleteReviewStyle,
  ensureThread,
  dispatchAgentRun,
  listRuns,
  cancelRun,
} = vi.hoisted(() => ({
  listReviewStyles: vi.fn(),
  getReviewStyle: vi.fn(),
  createReviewStyle: vi.fn(),
  updateReviewStyle: vi.fn(),
  setReviewStyleStatus: vi.fn(),
  deleteReviewStyle: vi.fn(),
  ensureThread: vi.fn(),
  dispatchAgentRun: vi.fn(),
  listRuns: vi.fn(),
  cancelRun: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));
vi.mock("../../src/db/queries/styles.js", () => ({
  listReviewStyles,
  getReviewStyle,
  createReviewStyle,
  updateReviewStyle,
  setReviewStyleStatus,
  deleteReviewStyle,
}));
vi.mock("../../src/services/langgraph.js", () => ({
  ensureThread,
  dispatchAgentRun,
  listRuns,
  cancelRun,
}));

import { generateAnalyzerThreadId } from "../../src/lib/thread-ids.js";
import { reviewStyleRoutes } from "../../src/routes/dashboard/review-styles.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

const sampleStyle = {
  fullName: "acme/widgets",
  customPrompt: "Be strict about tests",
  analysisSummary: null,
  status: "pending",
  topReviewers: [],
  prsSampled: null,
  reviewsSampled: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  ensureThread.mockResolvedValue(undefined);
  dispatchAgentRun.mockResolvedValue({ run_id: "r1" });
  listRuns.mockResolvedValue([]);
  cancelRun.mockResolvedValue(undefined);
});

describe("review styles CRUD", () => {
  it("requires a session", async () => {
    const res = await reviewStyleRoutes.request("/review-styles");
    expect(res.status).toBe(401);
  });

  it("lists styles", async () => {
    listReviewStyles.mockResolvedValue([sampleStyle]);
    const res = await reviewStyleRoutes.request("/review-styles", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([sampleStyle]);
  });

  it("creates a style and reports conflicts", async () => {
    createReviewStyle.mockResolvedValue(sampleStyle);
    const created = await reviewStyleRoutes.request("/review-styles/acme/widgets", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ customPrompt: "Be strict about tests" }),
    });
    expect(created.status).toBe(201);
    expect(createReviewStyle).toHaveBeenCalledWith("acme/widgets", "Be strict about tests");

    createReviewStyle.mockResolvedValue(null);
    const conflict = await reviewStyleRoutes.request("/review-styles/acme/widgets", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(conflict.status).toBe(409);
  });

  it("rejects invalid create payloads", async () => {
    const res = await reviewStyleRoutes.request("/review-styles/acme/widgets", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ customPrompt: 123 }),
    });
    expect(res.status).toBe(400);
  });

  it("gets a style or 404", async () => {
    getReviewStyle.mockResolvedValue(sampleStyle);
    const ok = await reviewStyleRoutes.request("/review-styles/acme/widgets", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(ok.status).toBe(200);
    expect(getReviewStyle).toHaveBeenCalledWith("acme/widgets");

    getReviewStyle.mockResolvedValue(null);
    const missing = await reviewStyleRoutes.request("/review-styles/acme/nope", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(missing.status).toBe(404);
  });

  it("updates the custom prompt", async () => {
    updateReviewStyle.mockResolvedValue({ ...sampleStyle, customPrompt: "New prompt" });
    const res = await reviewStyleRoutes.request("/review-styles/acme/widgets", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ customPrompt: "New prompt" }),
    });
    expect(res.status).toBe(200);
    expect(updateReviewStyle).toHaveBeenCalledWith("acme/widgets", { customPrompt: "New prompt" });

    updateReviewStyle.mockResolvedValue(null);
    const missing = await reviewStyleRoutes.request("/review-styles/acme/nope", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ customPrompt: null }),
    });
    expect(missing.status).toBe(404);
  });

  it("deletes a style", async () => {
    deleteReviewStyle.mockResolvedValue(true);
    const res = await reviewStyleRoutes.request("/review-styles/acme/widgets", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    deleteReviewStyle.mockResolvedValue(false);
    const missing = await reviewStyleRoutes.request("/review-styles/acme/nope", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(missing.status).toBe(404);
  });
});

describe("review style analysis", () => {
  it("dispatches the analyzer and marks the style running", async () => {
    getReviewStyle.mockResolvedValue(sampleStyle);
    setReviewStyleStatus.mockResolvedValue({ ...sampleStyle, status: "running" });

    const res = await reviewStyleRoutes.request("/review-styles/acme/widgets/analyze", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(202);
    expect((await res.json()).status).toBe("running");

    const threadId = generateAnalyzerThreadId("acme/widgets");
    expect(ensureThread).toHaveBeenCalledWith(
      threadId,
      expect.objectContaining({ source: "dashboard", repo: "acme/widgets" }),
    );
    expect(dispatchAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({
        threadId,
        assistantId: "analyzer",
        source: "dashboard",
        config: {
          configurable: {
            repo: { owner: "acme", name: "widgets", fullName: "acme/widgets" },
            source: "dashboard",
            github_login: "alice",
          },
        },
      }),
    );
    expect(setReviewStyleStatus).toHaveBeenCalledWith("acme/widgets", "running");
  });

  it("returns 404 when analyzing an unknown style", async () => {
    getReviewStyle.mockResolvedValue(null);
    const res = await reviewStyleRoutes.request("/review-styles/acme/nope/analyze", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(404);
    expect(dispatchAgentRun).not.toHaveBeenCalled();
  });

  it("cancels active analyzer runs and resets status", async () => {
    getReviewStyle.mockResolvedValue(sampleStyle);
    listRuns.mockResolvedValue([
      { run_id: "r1", status: "running" },
      { run_id: "r2", status: "success" },
      { run_id: "r3", status: "pending" },
    ]);
    setReviewStyleStatus.mockResolvedValue({ ...sampleStyle, status: "pending" });

    const res = await reviewStyleRoutes.request("/review-styles/acme/widgets/cancel", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(200);
    const threadId = generateAnalyzerThreadId("acme/widgets");
    expect(listRuns).toHaveBeenCalledWith(threadId);
    expect(cancelRun).toHaveBeenCalledTimes(2);
    expect(cancelRun).toHaveBeenCalledWith(threadId, "r1");
    expect(cancelRun).toHaveBeenCalledWith(threadId, "r3");
    expect(setReviewStyleStatus).toHaveBeenCalledWith("acme/widgets", "pending");
  });

  it("returns 404 when cancelling an unknown style", async () => {
    getReviewStyle.mockResolvedValue(null);
    const res = await reviewStyleRoutes.request("/review-styles/acme/nope/cancel", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(404);
  });
});
