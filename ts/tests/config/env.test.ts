import { describe, expect, it } from "vitest";
import { parseEnv } from "../../src/config/env.js";

const validEnv = {
  GITHUB_APP_ID: "1",
  GITHUB_APP_PRIVATE_KEY: "key",
  GITHUB_APP_INSTALLATION_ID: "2",
  GITHUB_APP_CLIENT_ID: "cid",
  GITHUB_APP_CLIENT_SECRET: "secret",
  DASHBOARD_BASE_URL: "http://localhost:5173",
  DASHBOARD_JWT_SECRET: "jwt-secret",
  SLACK_SIGNING_SECRET: "signing",
  SLACK_BOT_TOKEN: "xoxb-test",
  SLACK_BOT_USER_ID: "U123",
  SLACK_BOT_USERNAME: "openswe",
  LINEAR_WEBHOOK_SECRET: "linear-secret",
  GITHUB_WEBHOOK_SECRET: "gh-secret",
  DATABASE_URL: "postgres://postgres:password@localhost:5432/open-swe",
  TOKEN_ENCRYPTION_KEY: "enc-key",
};

describe("parseEnv", () => {
  it("applies defaults for optional values", () => {
    const env = parseEnv(validEnv);
    expect(env.PORT).toBe(3000);
    expect(env.LANGGRAPH_URL).toBe("http://localhost:2024");
    expect(env.DEFAULT_REPO_OWNER).toBe("langchain-ai");
    expect(env.CONFIGURED_ADMINS).toBe("");
    expect(env.NODE_ENV).toBe("development");
  });

  it("coerces PORT to a number", () => {
    expect(parseEnv({ ...validEnv, PORT: "8080" }).PORT).toBe(8080);
  });

  it("rejects missing required variables with a descriptive error", () => {
    const { DATABASE_URL: _omitted, ...incomplete } = validEnv;
    expect(() => parseEnv(incomplete)).toThrow(/DATABASE_URL/);
  });

  it("rejects malformed URLs", () => {
    expect(() => parseEnv({ ...validEnv, LANGGRAPH_URL: "not-a-url" })).toThrow(/LANGGRAPH_URL/);
  });

  it("rejects invalid NODE_ENV", () => {
    expect(() => parseEnv({ ...validEnv, NODE_ENV: "staging" })).toThrow(/NODE_ENV/);
  });
});
