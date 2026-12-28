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

export interface InstallationRepo {
  owner: string;
  name: string;
  fullName: string;
}

export async function listInstallationRepos(): Promise<InstallationRepo[]> {
  const octokit = await getGithubClient();
  const { data } = await octokit.rest.apps.listReposAccessibleToInstallation({
    per_page: 100,
  });
  return data.repositories.map((repo) => ({
    owner: repo.owner.login,
    name: repo.name,
    fullName: repo.full_name,
  }));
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

export async function fetchPrDiff(owner: string, repo: string, number: number): Promise<string> {
  const octokit = await getGithubClient();
  const response = await octokit.request("GET /repos/{owner}/{repo}/pulls/{pull_number}", {
    owner,
    repo,
    pull_number: number,
    headers: { accept: "application/vnd.github.diff" },
  });
  return response.data as unknown as string;
}

export interface GithubReviewComment {
  id: number;
  author: string;
  body: string;
  file: string | null;
  line: number | null;
  createdAt: string;
}

export async function fetchPrReviewComments(
  owner: string,
  repo: string,
  number: number,
): Promise<GithubReviewComment[]> {
  const octokit = await getGithubClient();
  const { data } = await octokit.rest.pulls.listReviewComments({
    owner,
    repo,
    pull_number: number,
    per_page: 100,
  });
  return data.map((comment) => ({
    id: comment.id,
    author: comment.user?.login ?? "unknown",
    body: comment.body,
    file: comment.path ?? null,
    line: comment.line ?? comment.original_line ?? null,
    createdAt: comment.created_at,
  }));
}

export async function createPrReviewComment(args: {
  owner: string;
  repo: string;
  number: number;
  body: string;
  file?: string;
  line?: number;
  commitId?: string;
}): Promise<void> {
  const octokit = await getGithubClient();
  if (args.file && args.line) {
    let commitId = args.commitId;
    if (!commitId) {
      const { data: pr } = await octokit.rest.pulls.get({
        owner: args.owner,
        repo: args.repo,
        pull_number: args.number,
      });
      commitId = pr.head.sha;
    }
    await octokit.rest.pulls.createReviewComment({
      owner: args.owner,
      repo: args.repo,
      pull_number: args.number,
      body: args.body,
      commit_id: commitId,
      path: args.file,
      line: args.line,
      side: "RIGHT",
    });
    return;
  }

  await octokit.rest.issues.createComment({
    owner: args.owner,
    repo: args.repo,
    issue_number: args.number,
    body: args.body,
  });
}
