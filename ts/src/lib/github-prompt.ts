import type { GithubComment } from "../services/github.js";

const MENTION_RE = /@open[\s-]?swe\b/i;

export function stripGithubMention(text: string): string {
  return text
    .replace(/@open[\s-]?swe\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractCommentsSinceLastMention(
  comments: GithubComment[],
  currentCommentId?: number,
): GithubComment[] {
  if (comments.length === 0) {
    return [];
  }

  const currentIndex =
    currentCommentId === undefined
      ? comments.length - 1
      : comments.findIndex((comment) => comment.id === currentCommentId);
  if (currentIndex === -1) {
    return [];
  }

  let start = 0;
  for (let i = currentIndex - 1; i >= 0; i--) {
    if (MENTION_RE.test(comments[i]!.body)) {
      start = i + 1;
      break;
    }
  }
  return comments.slice(start, currentIndex + 1);
}

export interface GithubPromptArgs {
  kind: "issue" | "pr";
  owner: string;
  repo: string;
  number: number;
  title: string;
  body?: string | null;
  author?: string | null;
  comments?: GithubComment[];
  file?: string | null;
  line?: number | null;
}

export function buildGithubPrompt(args: GithubPromptArgs): string {
  const label = args.kind === "pr" ? "Pull request" : "Issue";
  const lines = [`${label} ${args.owner}/${args.repo}#${args.number}: ${args.title}`];

  if (args.author) {
    lines.push(`Author: ${args.author}`);
  }
  if (args.body) {
    lines.push("", args.body);
  }
  if (args.file) {
    lines.push("", `Comment on ${args.file}${args.line ? `:${args.line}` : ""}`);
  }
  if (args.comments && args.comments.length > 0) {
    lines.push("", "Recent comments:");
    for (const comment of args.comments) {
      lines.push(`- ${comment.user}: ${stripGithubMention(comment.body)}`);
    }
  }
  return lines.join("\n");
}
