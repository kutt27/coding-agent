import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { env } from "../config/env.js";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;

function parseKeys(keyString: string): Buffer[] {
  return keyString
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean)
    .map((key) => createHash("sha256").update(key).digest());
}

function isHex(value: string): boolean {
  return value.length % 2 === 0 && /^[0-9a-f]*$/i.test(value);
}

export function encryptToken(token: string): string {
  const keys = parseKeys(env.TOKEN_ENCRYPTION_KEY);
  const key = keys[0];
  if (!key || key.length !== KEY_LENGTH) {
    throw new Error("TOKEN_ENCRYPTION_KEY must contain at least one non-empty key");
  }

  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${iv.toString("hex")}:${tag.toString("hex")}:${ciphertext.toString("hex")}`;
}

export function decryptToken(encrypted: string): string | null {
  const parts = encrypted.split(":");
  if (parts.length !== 3) {
    return null;
  }
  const [ivHex, tagHex, ciphertextHex] = parts as [string, string, string];
  if (!isHex(ivHex) || !isHex(tagHex) || !isHex(ciphertextHex)) {
    return null;
  }

  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const ciphertext = Buffer.from(ciphertextHex, "hex");
  if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH) {
    return null;
  }

  for (const key of parseKeys(env.TOKEN_ENCRYPTION_KEY)) {
    try {
      const decipher = createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return decrypted.toString("utf8");
    } catch {
      // Wrong key or tampered payload — try the next key.
    }
  }
  return null;
}

export function encryptJson(value: unknown): string {
  return encryptToken(JSON.stringify(value));
}

export function decryptJson<T = unknown>(encrypted: string): T | null {
  const plaintext = decryptToken(encrypted);
  if (plaintext === null) {
    return null;
  }
  try {
    return JSON.parse(plaintext) as T;
  } catch {
    return null;
  }
}
