import { describe, expect, it } from "vitest";
import type { Thread } from "@langchain/langgraph-sdk";
import { buildReviewSummary, mapReviewStatus } from "../../src/lib/review-summary.js";

function makeThread(overrides: Partial<Thread> = {}): Thread {
  return {
    thread_id: "review-1",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-02T00:00:00.000Z",
    metadata: {},
    status: "idle",
    values: {},
    interrupts: {},
    ...overrides,
  };
}

describe("mapReviewStatus", () => {
  it("maps thread and explicit statuses", () => {
    expect(mapReviewStatus("busy")).toBe("running");
    expect(mapReviewStatus("error")).toBe("failed");
    expect(mapReviewStatus("pending")).toBe("pending");
    expect(mapReviewStatus("completed")).toBe("completed");
    expect(mapReviewStatus("idle")).toBe("completed");
    expect(mapReviewStatus(undefined)).toBe("pending");
  });
});

describe("buildReviewSummary", () => {
  it("maps a reviewer thread", () => {
    const thread = makeThread({
      status: "busy",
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
        findings: [{ id: "f1" }, { id: "f2" }],
      },
    });

    expect(buildReviewSummary(thread)).toEqual({
      owner: "acme",
      repo: "widgets",
      number: 12,
      title: "Add feature",
      author: "alice",
      state: "open",
      status: "running",
      findingsCount: 2,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
      url: "https://github.com/acme/widgets/pull/12",
    });
  });

  it("returns null for non-review threads", () => {
    expect(buildReviewSummary(makeThread())).toBeNull();
    expect(buildReviewSummary(makeThread({ metadata: { pr: { title: "no number" } } }))).toBeNull();
  });

  it("applies fallbacks for sparse metadata", () => {
    const summary = buildReviewSummary(
      makeThread({
        metadata: {
          repo: "acme/widgets",
          github_login: "bob",
          pr: { number: 3, state: "weird" },
        },
      }),
    );
    expect(summary).toMatchObject({
      owner: "acme",
      repo: "widgets",
      title: "",
      author: "bob",
      state: "open",
      findingsCount: 0,
      url: "",
    });
  });
});
