import { describe, expect, it } from "vitest";
import {
  buildGithubPrompt,
  extractCommentsSinceLastMention,
  stripGithubMention,
} from "../../src/lib/github-prompt.js";

describe("stripGithubMention", () => {
  it("removes mention variants", () => {
    expect(stripGithubMention("@open-swe fix it")).toBe("fix it");
    expect(stripGithubMention("@openswe fix it")).toBe("fix it");
    expect(stripGithubMention("@open swe fix it")).toBe("fix it");
    expect(stripGithubMention("please @Open-SWE fix it")).toBe("please fix it");
  });
});

describe("extractCommentsSinceLastMention", () => {
  const comments = [
    { id: 1, user: "a", body: "initial comment" },
    { id: 2, user: "b", body: "@open-swe first request" },
    { id: 3, user: "a", body: "some follow-up" },
    { id: 4, user: "c", body: "@open-swe second request" },
  ];

  it("returns comments after the previous mention up to the current one", () => {
    expect(extractCommentsSinceLastMention(comments, 4).map((c) => c.id)).toEqual([3, 4]);
  });

  it("returns all comments up to the current one when there is no prior mention", () => {
    expect(extractCommentsSinceLastMention(comments, 2).map((c) => c.id)).toEqual([1, 2]);
  });

  it("defaults to the last comment when no id is given", () => {
    expect(extractCommentsSinceLastMention(comments).map((c) => c.id)).toEqual([3, 4]);
  });

  it("returns empty for unknown comment ids or empty lists", () => {
    expect(extractCommentsSinceLastMention(comments, 999)).toEqual([]);
    expect(extractCommentsSinceLastMention([])).toEqual([]);
  });
});

describe("buildGithubPrompt", () => {
  it("includes issue context and stripped comments", () => {
    const prompt = buildGithubPrompt({
      kind: "issue",
      owner: "acme",
      repo: "widgets",
      number: 5,
      title: "Bug",
      body: "It crashes",
      author: "alice",
      comments: [{ id: 1, user: "bob", body: "@open-swe fix it" }],
    });
    expect(prompt).toContain("Issue acme/widgets#5: Bug");
    expect(prompt).toContain("Author: alice");
    expect(prompt).toContain("It crashes");
    expect(prompt).toContain("- bob: fix it");
    expect(prompt).not.toMatch(/@open-swe/i);
  });

  it("includes file and line for review comments", () => {
    const prompt = buildGithubPrompt({
      kind: "pr",
      owner: "acme",
      repo: "widgets",
      number: 7,
      title: "Feature",
      file: "src/index.ts",
      line: 42,
    });
    expect(prompt).toContain("Pull request acme/widgets#7: Feature");
    expect(prompt).toContain("Comment on src/index.ts:42");
  });
});
