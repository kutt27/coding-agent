import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jwtVerify, importSPKI } from "jose";

const { privateKeyPem, publicKeyPem } = (() => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return {
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
})();

const { fakeEnv } = vi.hoisted(() => ({
  fakeEnv: {
    GITHUB_APP_ID: "12345",
    GITHUB_APP_PRIVATE_KEY: "",
    GITHUB_APP_INSTALLATION_ID: "99",
  },
}));

vi.mock("../../src/config/env.js", () => ({ env: fakeEnv }));

import {
  createGithubAppJwt,
  getInstallationToken,
  resetInstallationTokenCache,
} from "../../src/services/github-app.js";

beforeEach(() => {
  fakeEnv.GITHUB_APP_PRIVATE_KEY = privateKeyPem;
  resetInstallationTokenCache();
  vi.unstubAllGlobals();
});

describe("createGithubAppJwt", () => {
  it("signs an RS256 JWT with the app id as issuer", async () => {
    const jwt = await createGithubAppJwt();
    const publicKey = await importSPKI(publicKeyPem, "RS256");
    const { payload, protectedHeader } = await jwtVerify(jwt, publicKey);
    expect(protectedHeader.alg).toBe("RS256");
    expect(payload.iss).toBe("12345");
    expect(payload.exp! - payload.iat!).toBe(660);
  });

  it("accepts escaped newlines in the private key", async () => {
    fakeEnv.GITHUB_APP_PRIVATE_KEY = privateKeyPem.replace(/\n/g, "\\n");
    await expect(createGithubAppJwt()).resolves.toBeTypeOf("string");
  });
});

describe("getInstallationToken", () => {
  it("fetches and caches the installation token", async () => {
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ token: "ghs_token", expires_at: expiresAt }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(await getInstallationToken()).toBe("ghs_token");
    expect(await getInstallationToken()).toBe("ghs_token");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "https://api.github.com/app/installations/99/access_tokens",
    );
  });

  it("throws when GitHub rejects the request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("nope", { status: 401 })),
    );
    await expect(getInstallationToken()).rejects.toThrow(/401/);
  });
});
