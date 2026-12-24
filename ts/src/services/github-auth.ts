import { Octokit } from "octokit";
import { env } from "../config/env.js";

export interface GithubTokenResponse {
  access_token: string;
  token_type: string;
  scope: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
}

export interface GithubUserInfo {
  login: string;
  email: string | null;
  avatarUrl: string | null;
}

interface GithubTokenError {
  error?: string;
  error_description?: string;
}

async function requestGithubToken(body: Record<string, string>): Promise<GithubTokenResponse> {
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`GitHub token request failed with status ${res.status}`);
  }

  const data = (await res.json()) as GithubTokenResponse & GithubTokenError;
  if (data.error) {
    throw new Error(`GitHub token request error: ${data.error_description ?? data.error}`);
  }
  return data;
}

export async function exchangeGithubCode(code: string): Promise<GithubTokenResponse> {
  return requestGithubToken({
    client_id: env.GITHUB_APP_CLIENT_ID,
    client_secret: env.GITHUB_APP_CLIENT_SECRET,
    code,
  });
}

export async function refreshGithubToken(refreshToken: string): Promise<GithubTokenResponse> {
  return requestGithubToken({
    client_id: env.GITHUB_APP_CLIENT_ID,
    client_secret: env.GITHUB_APP_CLIENT_SECRET,
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
}

export async function fetchGithubUser(accessToken: string): Promise<GithubUserInfo> {
  const octokit = new Octokit({ auth: accessToken });
  const { data: user } = await octokit.rest.users.getAuthenticated();
  const { data: emails } = await octokit.rest.users.listEmailsForAuthenticatedUser();
  const primaryEmail = emails.find((entry) => entry.primary)?.email ?? user.email ?? null;

  return {
    login: user.login,
    email: primaryEmail,
    avatarUrl: user.avatar_url,
  };
}

export function parseExpiry(seconds: number | undefined): Date | null {
  if (!seconds) {
    return null;
  }
  return new Date(Date.now() + seconds * 1000);
}
