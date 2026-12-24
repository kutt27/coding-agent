import type { Thread } from "@langchain/langgraph-sdk";
import type {
  DiffStats,
  ThreadMetadata,
  ThreadPullRequest,
  ThreadSource,
  ThreadStatus,
  ThreadSummary,
} from "@open-swe/shared";

const VALID_SOURCES: readonly ThreadSource[] = [
  "slack",
  "linear",
  "github",
  "dashboard",
  "schedule",
];

function mapStatus(status: Thread["status"]): ThreadStatus {
  if (status === "busy") {
    return "running";
  }
  if (status === "error") {
    return "error";
  }
  return "idle";
}

function parsePr(value: unknown): ThreadPullRequest | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const pr = value as Record<string, unknown>;
  if (
    typeof pr.number !== "number" ||
    typeof pr.title !== "string" ||
    typeof pr.state !== "string" ||
    typeof pr.headRef !== "string" ||
    typeof pr.baseRef !== "string" ||
    typeof pr.url !== "string"
  ) {
    return undefined;
  }
  return {
    number: pr.number,
    title: pr.title,
    state: pr.state as ThreadPullRequest["state"],
    headRef: pr.headRef,
    baseRef: pr.baseRef,
    url: pr.url,
  };
}

function parseDiffStats(value: unknown): DiffStats | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const stats = value as Record<string, unknown>;
  if (
    typeof stats.files !== "number" ||
    typeof stats.additions !== "number" ||
    typeof stats.deletions !== "number"
  ) {
    return undefined;
  }
  return {
    files: stats.files,
    additions: stats.additions,
    deletions: stats.deletions,
  };
}

export function buildThreadSummary(thread: Thread, viewerLogin: string): ThreadSummary {
  const metadata = (thread.metadata ?? {}) as ThreadMetadata;
  const source = VALID_SOURCES.includes(metadata.source) ? metadata.source : "dashboard";
  const repoFullName = metadata.repo_full_name ?? metadata.repo ?? "";

  const summary: ThreadSummary = {
    id: thread.thread_id,
    title: metadata.title ?? "Untitled",
    repo: metadata.repo ?? repoFullName,
    repoFullName,
    branch: metadata.branch ?? "",
    model: metadata.model ?? "",
    effort: metadata.effort ?? null,
    planMode: metadata.plan_mode ?? false,
    planStatus: metadata.plan_status ?? null,
    source,
    status: mapStatus(thread.status),
    viewed: metadata.viewed ?? false,
    resolved: metadata.resolved ?? false,
    createdAt: Date.parse(thread.created_at),
    updatedAt: Date.parse(thread.updated_at),
    isOwner: metadata.github_login === viewerLogin,
    traceUrl: metadata.trace_url ?? null,
    sandboxId: metadata.sandbox_id ?? null,
  };

  const pr = parsePr(metadata.pr);
  if (pr) {
    summary.pr = pr;
  }

  const diffStats = parseDiffStats(metadata.diff_stats);
  if (diffStats) {
    summary.diffStats = diffStats;
  }

  return summary;
}
