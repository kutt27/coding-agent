import { describe, expect, it, vi } from "vitest";

const { fakeEnv } = vi.hoisted(() => ({
  fakeEnv: { CONFIGURED_ADMINS: "alice, Bob ,, " },
}));

vi.mock("../../src/config/env.js", () => ({ env: fakeEnv }));

import { isConfiguredAdmin } from "../../src/middleware/admin.js";

describe("isConfiguredAdmin", () => {
  it("matches configured logins case-insensitively", () => {
    expect(isConfiguredAdmin("alice")).toBe(true);
    expect(isConfiguredAdmin("ALICE")).toBe(true);
    expect(isConfiguredAdmin("bob")).toBe(true);
  });

  it("rejects logins not in the list", () => {
    expect(isConfiguredAdmin("carol")).toBe(false);
    expect(isConfiguredAdmin("")).toBe(false);
  });

  it("returns false when no admins are configured", () => {
    fakeEnv.CONFIGURED_ADMINS = "";
    expect(isConfiguredAdmin("alice")).toBe(false);
    fakeEnv.CONFIGURED_ADMINS = "alice, Bob ,, ";
  });
});
