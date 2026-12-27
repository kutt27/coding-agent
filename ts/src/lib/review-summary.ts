import type { Thread } from "@langchain/langgraph-sdk";
import type { Finding, ReviewStatus, ReviewSummary } from "@open-swe/shared";

const PR_STATES = ["draft", "open", "merged", "closed"] as const;

export function mapReviewStatus(value: unknown): ReviewStatus {
  switch (value) {
    case "running":
    case "busy":
      return "running";
    case "failed":
    case "error":
      return "failed";
    case "pending":
      return "pending";
    case "completed":
    case "idle":
    case "interrupted":
      return "completed";
    default:
      return "pending";
  }
}

export function mapPrState(value: unknown): ReviewSummary["state"] {
  return PR_STATES.includes(value as (typeof PR_STATES)[number])
    ? (value as ReviewSummary["state"])
    : "open";
}

export function getThreadFindings(thread: Thread): Finding[] {
  const metadata = thread.metadata as Record<string, unknown>;
  return Array.isArray(metadata.findings) ? (metadata.findings as Finding[]) : [];
}

export function getThreadReviewSummaryText(thread: Thread): string | null {
  const metadata = thread.metadata as Record<string, unknown>;
  return typeof metadata.review_summary === "string" ? metadata.review_summary : null;
}

export function buildReviewSummary(thread: Thread): ReviewSummary | null {
  if (!thread || typeof thread.thread_id !== "string") {
    return null;
  }
  const metadata = thread.metadata as Record<string, unknown>;
  const pr = metadata.pr as Record<string, unknown> | undefined;
  if (!pr || typeof pr.number !== "number") {
    return null;
  }

  const fullName =
    (typeof metadata.repo_full_name === "string" ? metadata.repo_full_name : null) ??
    (typeof metadata.repo === "string" ? metadata.repo : "");
  const [owner = "", repo = ""] = fullName.split("/");

  const findings = getThreadFindings(thread);
  const status = mapReviewStatus(metadata.review_status ?? thread.status);
  const author =
    (typeof metadata.author === "string" ? metadata.author : null) ??
    (typeof metadata.github_login === "string" ? metadata.github_login : "");

  return {
    owner,
    repo,
    number: pr.number,
    title: typeof pr.title === "string" ? pr.title : "",
    author,
    state: mapPrState(pr.state),
    status,
    findingsCount: findings.length,
    createdAt: thread.created_at,
    updatedAt: thread.updated_at,
    url: typeof pr.url === "string" ? pr.url : "",
  };
}
