import { SignJWT, importPKCS8 } from "jose";
import { env } from "../config/env.js";

export async function createGithubAppJwt(): Promise<string> {
  const privateKey = env.GITHUB_APP_PRIVATE_KEY.replace(/\\n/g, "\n");
  const key = await importPKCS8(privateKey, "RS256");
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({})
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(env.GITHUB_APP_ID)
    .setIssuedAt(now - 60)
    .setExpirationTime(now + 10 * 60)
    .sign(key);
}

interface InstallationTokenResponse {
  token: string;
  expires_at: string;
}

let cachedToken: { token: string; expiresAt: number } | null = null;

export function resetInstallationTokenCache(): void {
  cachedToken = null;
}

export async function getInstallationToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt - Date.now() > 60_000) {
    return cachedToken.token;
  }

  const jwt = await createGithubAppJwt();
  const res = await fetch(
    `https://api.github.com/app/installations/${env.GITHUB_APP_INSTALLATION_ID}/access_tokens`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${jwt}`,
        Accept: "application/vnd.github+json",
      },
    },
  );

  if (!res.ok) {
    throw new Error(`Failed to create GitHub installation token: ${res.status}`);
  }

  const data = (await res.json()) as InstallationTokenResponse;
  cachedToken = { token: data.token, expiresAt: Date.parse(data.expires_at) };
  return data.token;
}
