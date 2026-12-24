import { Octokit } from "octokit";
import { getInstallationToken } from "./github-app.js";

export async function getGithubClient(): Promise<Octokit> {
  const token = await getInstallationToken();
  return new Octokit({ auth: token });
}

export interface GithubPrInfo {
  number: number;
  title: string;
  headRef: string;
  baseRef: string;
  headSha: string;
  draft: boolean;
  url: string;
}

export interface GithubComment {
  id: number;
  user: string;
  body: string;
}

export async function addIssueCommentReaction(args: {
  owner: string;
  repo: string;
  commentId: number;
  content?: "eyes" | "+1";
}): Promise<void> {
  const octokit = await getGithubClient();
  await octokit.rest.reactions.createForIssueComment({
    owner: args.owner,
    repo: args.repo,
    comment_id: args.commentId,
    content: args.content ?? "eyes",
  });
}

export async function fetchPr(owner: string, repo: string, number: number): Promise<GithubPrInfo> {
  const octokit = await getGithubClient();
  const { data } = await octokit.rest.pulls.get({ owner, repo, pull_number: number });
  return {
    number: data.number,
    title: data.title,
    headRef: data.head.ref,
    baseRef: data.base.ref,
    headSha: data.head.sha,
    draft: Boolean(data.draft),
    url: data.html_url,
  };
}

export async function findOpenPrsForBranch(
  owner: string,
  repo: string,
  branch: string,
): Promise<GithubPrInfo[]> {
  const octokit = await getGithubClient();
  const { data } = await octokit.rest.pulls.list({
    owner,
    repo,
    head: `${owner}:${branch}`,
    state: "open",
  });
  return data.map((pr) => ({
    number: pr.number,
    title: pr.title,
    headRef: pr.head.ref,
    baseRef: pr.base.ref,
    headSha: pr.head.sha,
    draft: Boolean(pr.draft),
    url: pr.html_url,
  }));
}

export async function postIssueComment(args: {
  owner: string;
  repo: string;
  issueNumber: number;
  body: string;
}): Promise<void> {
  const octokit = await getGithubClient();
  await octokit.rest.issues.createComment({
    owner: args.owner,
    repo: args.repo,
    issue_number: args.issueNumber,
    body: args.body,
  });
}

export async function fetchIssueComments(
  owner: string,
  repo: string,
  issueNumber: number,
): Promise<GithubComment[]> {
  const octokit = await getGithubClient();
  const { data } = await octokit.rest.issues.listComments({
    owner,
    repo,
    issue_number: issueNumber,
    per_page: 100,
  });
  return data.map((comment) => ({
    id: comment.id,
    user: comment.user?.login ?? "unknown",
    body: comment.body ?? "",
  }));
}
