import { describe, expect, it } from "vitest";
import type { Thread } from "@langchain/langgraph-sdk";
import { buildThreadSummary } from "../../src/lib/thread-summary.js";

function makeThread(overrides: Partial<Thread> = {}): Thread {
  return {
    thread_id: "thread-1",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-02T00:00:00.000Z",
    metadata: {},
    status: "idle",
    values: {},
    interrupts: {},
    ...overrides,
  };
}

describe("buildThreadSummary", () => {
  it("maps full metadata", () => {
    const thread = makeThread({
      metadata: {
        title: "Fix login bug",
        repo: "open-swe",
        repo_full_name: "langchain-ai/open-swe",
        branch: "fix/login",
        model: "claude-sonnet-4-5",
        effort: "high",
        plan_mode: true,
        plan_status: "approved",
        source: "slack",
        viewed: true,
        resolved: true,
        github_login: "alice",
        trace_url: "https://smith.example.com/trace/1",
        sandbox_id: "sbx-1",
        pr: {
          number: 42,
          title: "Fix login",
          state: "open",
          headRef: "fix/login",
          baseRef: "main",
          url: "https://github.com/langchain-ai/open-swe/pull/42",
        },
        diff_stats: { files: 3, additions: 10, deletions: 4 },
      },
    });

    expect(buildThreadSummary(thread, "alice")).toEqual({
      id: "thread-1",
      title: "Fix login bug",
      repo: "open-swe",
      repoFullName: "langchain-ai/open-swe",
      branch: "fix/login",
      model: "claude-sonnet-4-5",
      effort: "high",
      planMode: true,
      planStatus: "approved",
      source: "slack",
      status: "idle",
      viewed: true,
      resolved: true,
      createdAt: Date.parse("2026-01-01T00:00:00.000Z"),
      updatedAt: Date.parse("2026-01-02T00:00:00.000Z"),
      isOwner: true,
      traceUrl: "https://smith.example.com/trace/1",
      sandboxId: "sbx-1",
      pr: {
        number: 42,
        title: "Fix login",
        state: "open",
        headRef: "fix/login",
        baseRef: "main",
        url: "https://github.com/langchain-ai/open-swe/pull/42",
      },
      diffStats: { files: 3, additions: 10, deletions: 4 },
    });
  });

  it("applies defaults for empty metadata", () => {
    const summary = buildThreadSummary(makeThread(), "alice");
    expect(summary).toEqual({
      id: "thread-1",
      title: "Untitled",
      repo: "",
      repoFullName: "",
      branch: "",
      model: "",
      effort: null,
      planMode: false,
      planStatus: null,
      source: "dashboard",
      status: "idle",
      viewed: false,
      resolved: false,
      createdAt: Date.parse("2026-01-01T00:00:00.000Z"),
      updatedAt: Date.parse("2026-01-02T00:00:00.000Z"),
      isOwner: false,
      traceUrl: null,
      sandboxId: null,
    });
  });

  it("falls back to repo for repoFullName", () => {
    const summary = buildThreadSummary(makeThread({ metadata: { repo: "owner/repo" } }), "alice");
    expect(summary.repoFullName).toBe("owner/repo");
  });

  it("maps SDK thread statuses", () => {
    expect(buildThreadSummary(makeThread({ status: "busy" }), "alice").status).toBe("running");
    expect(buildThreadSummary(makeThread({ status: "error" }), "alice").status).toBe("error");
    expect(buildThreadSummary(makeThread({ status: "idle" }), "alice").status).toBe("idle");
    expect(buildThreadSummary(makeThread({ status: "interrupted" }), "alice").status).toBe("idle");
  });

  it("falls back to dashboard for unknown source", () => {
    const summary = buildThreadSummary(makeThread({ metadata: { source: "email" } }), "alice");
    expect(summary.source).toBe("dashboard");
  });

  it("ignores malformed pr and diff_stats", () => {
    const summary = buildThreadSummary(
      makeThread({
        metadata: { pr: { number: "42" }, diff_stats: { files: 1 } },
      }),
      "alice",
    );
    expect(summary.pr).toBeUndefined();
    expect(summary.diffStats).toBeUndefined();
  });

  it("sets isOwner only for the matching login", () => {
    const thread = makeThread({ metadata: { github_login: "alice" } });
    expect(buildThreadSummary(thread, "alice").isOwner).toBe(true);
    expect(buildThreadSummary(thread, "bob").isOwner).toBe(false);
  });
});
