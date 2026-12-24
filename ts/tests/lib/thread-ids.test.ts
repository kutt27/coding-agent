import { describe, expect, it } from "vitest";
import {
  generateGithubIssueThreadId,
  generateGithubPrThreadId,
  generateLinearThreadId,
  generateReviewerThreadId,
  generateSlackThreadId,
} from "../../src/lib/thread-ids.js";
import { parseRepoFullName } from "../../src/lib/repo.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("thread ids", () => {
  it("are deterministic UUIDs", () => {
    expect(generateSlackThreadId("C1", "123.456")).toBe(generateSlackThreadId("C1", "123.456"));
    expect(generateSlackThreadId("C1", "123.456")).toMatch(UUID_RE);
    expect(generateLinearThreadId("issue-1")).toMatch(UUID_RE);
    expect(generateGithubIssueThreadId("issue-1")).toMatch(UUID_RE);
    expect(generateGithubPrThreadId("owner", "repo", "branch")).toMatch(UUID_RE);
    expect(generateReviewerThreadId("owner", "repo", 7)).toMatch(UUID_RE);
  });

  it("differ across sources and inputs", () => {
    expect(generateSlackThreadId("C1", "1")).not.toBe(generateSlackThreadId("C1", "2"));
    expect(generateLinearThreadId("1")).not.toBe(generateGithubIssueThreadId("1"));
    expect(generateGithubPrThreadId("o", "r", "main")).not.toBe(
      generateGithubPrThreadId("o", "r", "dev"),
    );
  });
});

describe("parseRepoFullName", () => {
  it("parses owner/name", () => {
    expect(parseRepoFullName("langchain-ai/open-swe")).toEqual({
      owner: "langchain-ai",
      name: "open-swe",
      fullName: "langchain-ai/open-swe",
    });
  });

  it("rejects malformed values", () => {
    expect(parseRepoFullName("nope")).toBeNull();
    expect(parseRepoFullName("a/b/c")).toBeNull();
    expect(parseRepoFullName("/repo")).toBeNull();
    expect(parseRepoFullName("owner/")).toBeNull();
  });
});
