import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  searchThreads,
  getThread,
  ensureThread,
  dispatchAgentRun,
  fetchPrDiff,
  fetchPrReviewComments,
  createPrReviewComment,
} = vi.hoisted(() => ({
  searchThreads: vi.fn(),
  getThread: vi.fn(),
  ensureThread: vi.fn(),
  dispatchAgentRun: vi.fn(),
  fetchPrDiff: vi.fn(),
  fetchPrReviewComments: vi.fn(),
  createPrReviewComment: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));
vi.mock("../../src/services/langgraph.js", () => ({
  searchThreads,
  getThread,
  ensureThread,
  dispatchAgentRun,
}));
vi.mock("../../src/services/github.js", () => ({
  fetchPrDiff,
  fetchPrReviewComments,
  createPrReviewComment,
}));

import { generateReviewerThreadId } from "../../src/lib/thread-ids.js";
import { reviewRoutes } from "../../src/routes/dashboard/reviews.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

function reviewThread() {
  return {
    thread_id: generateReviewerThreadId("acme", "widgets", 12),
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-02T00:00:00.000Z",
    status: "idle",
    values: {},
    interrupts: {},
    metadata: {
      repo: "acme/widgets",
      repo_full_name: "acme/widgets",
      author: "alice",
      pr: {
        number: 12,
        title: "Add feature",
        state: "open",
        url: "https://github.com/acme/widgets/pull/12",
      },
      findings: [{ id: "f1", title: "Missing test" }],
      review_summary: "One issue found.",
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  ensureThread.mockResolvedValue(undefined);
  dispatchAgentRun.mockResolvedValue({ run_id: "r1" });
  createPrReviewComment.mockResolvedValue(undefined);
});

describe("GET /reviews", () => {
  it("requires a session", async () => {
    const res = await reviewRoutes.request("/reviews");
    expect(res.status).toBe(401);
  });

  it("returns only review threads as summaries", async () => {
    searchThreads.mockResolvedValue([
      reviewThread(),
      {
        thread_id: "agent-thread",
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
        status: "idle",
        values: {},
        interrupts: {},
        metadata: { source: "slack" },
      },
    ]);

    const res = await reviewRoutes.request("/reviews", {
      headers: { Cookie: await cookieFor("alice") },
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({
      owner: "acme",
      repo: "widgets",
      number: 12,
      findingsCount: 1,
    });
  });
});

describe("GET /reviews/:owner/:repo/:number", () => {
  it("validates the review number", async () => {
    const res = await reviewRoutes.request("/reviews/acme/widgets/abc", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(400);
  });

  it("returns 404 for missing reviews", async () => {
    getThread.mockResolvedValue({ detail: "not found" });
    const res = await reviewRoutes.request("/reviews/acme/widgets/12", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(404);
  });

  it("returns findings and summary", async () => {
    getThread.mockResolvedValue(reviewThread());
    const res = await reviewRoutes.request("/reviews/acme/widgets/12", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(getThread).toHaveBeenCalledWith(generateReviewerThreadId("acme", "widgets", 12));
    const body = await res.json();
    expect(body).toMatchObject({
      number: 12,
      findings: [{ id: "f1", title: "Missing test" }],
      summary: "One issue found.",
    });
  });
});

describe("GET /reviews/:owner/:repo/:number/diff", () => {
  it("returns the raw diff", async () => {
    fetchPrDiff.mockResolvedValue("diff --git a/x b/x\n+added");
    const res = await reviewRoutes.request("/reviews/acme/widgets/12/diff", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(await res.text()).toBe("diff --git a/x b/x\n+added");
    expect(fetchPrDiff).toHaveBeenCalledWith("acme", "widgets", 12);
  });
});

describe("POST /reviews/:owner/:repo/:number/re-review", () => {
  it("dispatches a reviewer run", async () => {
    const res = await reviewRoutes.request("/reviews/acme/widgets/12/re-review", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(202);

    const threadId = generateReviewerThreadId("acme", "widgets", 12);
    expect(ensureThread).toHaveBeenCalledWith(
      threadId,
      expect.objectContaining({ repo: "acme/widgets", pr: { number: 12 } }),
    );
    expect(dispatchAgentRun).toHaveBeenCalledWith(
      expect.objectContaining({
        threadId,
        assistantId: "reviewer",
        source: "dashboard",
        config: {
          configurable: {
            repo: { owner: "acme", name: "widgets", fullName: "acme/widgets" },
            pr_number: 12,
            source: "dashboard",
            github_login: "alice",
          },
        },
      }),
    );
  });
});

describe("review comments", () => {
  it("lists PR review comments", async () => {
    fetchPrReviewComments.mockResolvedValue([
      {
        id: 1,
        author: "bob",
        body: "Looks good",
        file: "src/index.ts",
        line: 10,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    const res = await reviewRoutes.request("/reviews/acme/widgets/12/comments", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([
      {
        id: 1,
        author: "bob",
        body: "Looks good",
        file: "src/index.ts",
        line: 10,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  });

  it("creates review comments and validates payloads", async () => {
    const ok = await reviewRoutes.request("/reviews/acme/widgets/12/comments", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ body: "Nit: rename this", file: "src/index.ts", line: 10 }),
    });
    expect(ok.status).toBe(201);
    expect(createPrReviewComment).toHaveBeenCalledWith({
      owner: "acme",
      repo: "widgets",
      number: 12,
      body: "Nit: rename this",
      file: "src/index.ts",
      line: 10,
      commitId: undefined,
    });

    const invalid = await reviewRoutes.request("/reviews/acme/widgets/12/comments", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ body: "" }),
    });
    expect(invalid.status).toBe(400);
  });
});
