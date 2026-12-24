import { describe, expect, it } from "vitest";
import {
  messageInputSchema,
  profileUpdateSchema,
  repoFullNameSchema,
  threadMetadataSchema,
} from "../src/index.js";

describe("thread validation", () => {
  it("accepts minimal thread metadata", () => {
    expect(threadMetadataSchema.parse({ source: "slack" }).source).toBe("slack");
  });

  it("rejects unknown source", () => {
    expect(() => threadMetadataSchema.parse({ source: "email" })).toThrow();
  });

  it("preserves extra metadata keys", () => {
    const parsed = threadMetadataSchema.parse({ source: "github", custom_flag: true });
    expect(parsed.custom_flag).toBe(true);
  });

  it("validates repo full name", () => {
    expect(repoFullNameSchema.parse("langchain-ai/open-swe")).toBe("langchain-ai/open-swe");
    expect(() => repoFullNameSchema.parse("not-a-repo")).toThrow();
  });

  it("requires non-empty message", () => {
    expect(() => messageInputSchema.parse({ message: "" })).toThrow();
  });
});

describe("profile validation", () => {
  it("accepts partial updates", () => {
    expect(profileUpdateSchema.parse({ createPrs: true })).toEqual({ createPrs: true });
  });

  it("rejects invalid defaultRepo", () => {
    expect(() => profileUpdateSchema.parse({ defaultRepo: "nope" })).toThrow();
  });

  it("allows clearing nullable fields", () => {
    expect(profileUpdateSchema.parse({ defaultRepo: null })).toEqual({ defaultRepo: null });
  });
});
