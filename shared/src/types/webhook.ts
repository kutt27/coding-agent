import type { ThreadSource } from "./thread.js";

export interface WebhookEnvelope<TPayload = unknown> {
  source: ThreadSource;
  eventType: string;
  deliveryId: string;
  payload: TPayload;
}

export interface RunCompletionPayload {
  status: "error" | "timeout";
  thread_id: string;
  run_id: string;
}

export interface SlackMentionPayload {
  channel: string;
  thread_ts: string;
  ts: string;
  user: string;
  text: string;
}

export interface LinearCommentPayload {
  issueId: string;
  issueIdentifier: string;
  body: string;
  userId: string;
}

export interface GithubCommentPayload {
  repoOwner: string;
  repoName: string;
  issueOrPrNumber: number;
  commentId: number;
  author: string;
  body: string;
}
