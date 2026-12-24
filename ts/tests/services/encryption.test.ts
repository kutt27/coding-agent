import { beforeEach, describe, expect, it, vi } from "vitest";

const { fakeEnv } = vi.hoisted(() => ({
  fakeEnv: { TOKEN_ENCRYPTION_KEY: "primary-key" },
}));

vi.mock("../../src/config/env.js", () => ({ env: fakeEnv }));

import {
  decryptJson,
  decryptToken,
  encryptJson,
  encryptToken,
} from "../../src/services/encryption.js";

beforeEach(() => {
  fakeEnv.TOKEN_ENCRYPTION_KEY = "primary-key";
});

describe("token encryption", () => {
  it("round-trips a token", () => {
    const encrypted = encryptToken("gho_secret_token");
    expect(encrypted).not.toContain("gho_secret_token");
    expect(decryptToken(encrypted)).toBe("gho_secret_token");
  });

  it("uses a random IV so ciphertexts differ", () => {
    const a = encryptToken("same-token");
    const b = encryptToken("same-token");
    expect(a).not.toBe(b);
    expect(decryptToken(a)).toBe("same-token");
    expect(decryptToken(b)).toBe("same-token");
  });

  it("stores iv:tag:ciphertext as hex", () => {
    const parts = encryptToken("x").split(":");
    expect(parts).toHaveLength(3);
    expect(parts[0]).toHaveLength(24);
    expect(parts[1]).toHaveLength(32);
  });

  it("handles empty strings", () => {
    expect(decryptToken(encryptToken(""))).toBe("");
  });

  it("supports key rotation: decrypts with the old key listed second", () => {
    const encrypted = encryptToken("rotating-token");

    fakeEnv.TOKEN_ENCRYPTION_KEY = "new-key,primary-key";
    expect(decryptToken(encrypted)).toBe("rotating-token");

    fakeEnv.TOKEN_ENCRYPTION_KEY = "new-key";
    expect(decryptToken(encrypted)).toBeNull();
  });

  it("encrypts with the first key", () => {
    fakeEnv.TOKEN_ENCRYPTION_KEY = "new-key,old-key";
    const encrypted = encryptToken("fresh");

    fakeEnv.TOKEN_ENCRYPTION_KEY = "old-key";
    expect(decryptToken(encrypted)).toBeNull();
  });

  it("returns null for malformed input", () => {
    expect(decryptToken("")).toBeNull();
    expect(decryptToken("not-an-encrypted-token")).toBeNull();
    expect(decryptToken("zz:zz:zz")).toBeNull();
    expect(decryptToken("00:00:00")).toBeNull();
  });

  it("returns null when ciphertext or tag is tampered", () => {
    const [iv, tag, ciphertext] = encryptToken("tamper-me").split(":") as [
      string,
      string,
      string,
    ];
    const flippedTag = (tag[0] === "0" ? "1" : "0") + tag.slice(1);
    expect(decryptToken(`${iv}:${flippedTag}:${ciphertext}`)).toBeNull();

    const flippedCipher = (ciphertext[0] === "0" ? "1" : "0") + ciphertext.slice(1);
    expect(decryptToken(`${iv}:${tag}:${flippedCipher}`)).toBeNull();
  });

  it("throws when no encryption key is configured", () => {
    fakeEnv.TOKEN_ENCRYPTION_KEY = " ";
    expect(() => encryptToken("x")).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });
});

describe("json helpers", () => {
  it("round-trips structured data", () => {
    const value = { apiKey: "abc", nested: { items: [1, 2, 3] } };
    expect(decryptJson<typeof value>(encryptJson(value))).toEqual(value);
  });

  it("returns null for invalid ciphertext or invalid JSON", () => {
    expect(decryptJson("garbage")).toBeNull();
    expect(decryptJson(encryptToken("not json"))).toBeNull();
  });
});
