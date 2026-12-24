import { LinearClient } from "@linear/sdk";
import { env } from "../config/env.js";

let cachedClient: LinearClient | null = null;

export function getLinearClient(): LinearClient {
  if (!cachedClient) {
    cachedClient = new LinearClient({ apiKey: env.LINEAR_API_KEY });
  }
  return cachedClient;
}

export interface LinearIssueInfo {
  id: string;
  identifier: string;
  title: string;
  description: string | null;
  url: string;
}

export async function fetchLinearIssue(issueId: string): Promise<LinearIssueInfo> {
  const issue = await getLinearClient().issue(issueId);
  return {
    id: issue.id,
    identifier: issue.identifier,
    title: issue.title,
    description: issue.description ?? null,
    url: issue.url,
  };
}

export async function reactToLinearComment(commentId: string, emoji = "eyes"): Promise<void> {
  await getLinearClient().createReaction({ commentId, emoji });
}

export async function postLinearComment(issueId: string, body: string): Promise<void> {
  await getLinearClient().createComment({ issueId, body });
}

export function stripLinearMention(text: string): string {
  return text
    .replace(/@openswe\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildLinearPrompt(issue: LinearIssueInfo, commentBody: string): string {
  const lines = [`Linear issue ${issue.identifier}: ${issue.title}`];
  if (issue.description) {
    lines.push("", issue.description);
  }
  lines.push("", "Comment:", stripLinearMention(commentBody));
  return lines.join("\n");
}
