export type ThreadSource = "slack" | "linear" | "github" | "dashboard" | "schedule";

export type ThreadStatus = "running" | "error" | "finished" | "idle";

export interface ThreadPullRequest {
  number: number;
  title: string;
  state: "draft" | "open" | "merged" | "closed";
  headRef: string;
  baseRef: string;
  url: string;
}

export interface DiffStats {
  files: number;
  additions: number;
  deletions: number;
}

export interface ThreadSummary {
  id: string;
  title: string;
  repo: string;
  repoFullName: string;
  branch: string;
  model: string;
  effort: string | null;
  planMode: boolean;
  planStatus: string | null;
  source: ThreadSource;
  status: ThreadStatus;
  viewed: boolean;
  resolved: boolean;
  createdAt: number;
  updatedAt: number;
  isOwner: boolean;
  traceUrl: string | null;
  sandboxId: string | null;
  pr?: ThreadPullRequest;
  diffStats?: DiffStats;
}

export interface SlackThreadRef {
  channel_id: string;
  thread_ts: string;
}

export interface LinearIssueRef {
  id: string;
  identifier: string;
  title: string;
}

export interface ThreadMetadata {
  title?: string;
  repo?: string;
  repo_full_name?: string;
  github_login?: string;
  source: ThreadSource;
  slack_thread?: SlackThreadRef;
  linear_issue?: LinearIssueRef;
  branch?: string;
  model?: string;
  effort?: string;
  plan_mode?: boolean;
  plan_status?: string | null;
  resolved?: boolean;
  viewed?: boolean;
  trace_url?: string | null;
  sandbox_id?: string | null;
  [key: string]: unknown;
}
