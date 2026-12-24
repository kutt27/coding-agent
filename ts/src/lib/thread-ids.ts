import { createHash } from "node:crypto";

function formatUuidFromHash(hash: string): string {
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
}

function deterministicUuid(key: string): string {
  return formatUuidFromHash(createHash("sha256").update(key).digest("hex"));
}

export function generateSlackThreadId(channelId: string, threadTs: string): string {
  return deterministicUuid(`slack:${channelId}:${threadTs}`);
}

export function generateLinearThreadId(issueId: string): string {
  return deterministicUuid(`linear-issue:${issueId}`);
}

export function generateGithubIssueThreadId(issueId: string): string {
  return deterministicUuid(`github-issue:${issueId}`);
}

export function generateGithubPrThreadId(owner: string, repo: string, branch: string): string {
  return deterministicUuid(`github-pr:${owner}/${repo}:${branch}`);
}

export function generateReviewerThreadId(owner: string, repo: string, prNumber: number): string {
  return deterministicUuid(`${owner}/${repo}/pr/${prNumber}/reviewer`);
}

export function generateAnalyzerThreadId(fullName: string): string {
  return deterministicUuid(`analyzer:${fullName}`);
}
