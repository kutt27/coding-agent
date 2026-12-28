import { Hono } from "hono";
import { requireSession, type AppEnv } from "../../middleware/session.js";
import { searchThreads } from "../../services/langgraph.js";

export const usageRoutes = new Hono<AppEnv>();

export interface UsageLeaderboardEntry {
  login: string;
  threads: number;
  resolved: number;
  lastActiveAt: string;
}

usageRoutes.get("/agent-usage-leaderboard", requireSession, async (c) => {
  const threads = await searchThreads({});

  const byLogin = new Map<string, UsageLeaderboardEntry>();
  for (const thread of threads) {
    if (!thread || typeof thread.thread_id !== "string") {
      continue;
    }
    const metadata = (thread.metadata ?? {}) as Record<string, unknown>;
    const login = metadata.github_login;
    if (typeof login !== "string" || !login) {
      continue;
    }

    const entry = byLogin.get(login) ?? {
      login,
      threads: 0,
      resolved: 0,
      lastActiveAt: thread.updated_at,
    };
    entry.threads += 1;
    if (metadata.resolved === true) {
      entry.resolved += 1;
    }
    if (Date.parse(thread.updated_at) > Date.parse(entry.lastActiveAt)) {
      entry.lastActiveAt = thread.updated_at;
    }
    byLogin.set(login, entry);
  }

  const leaderboard = [...byLogin.values()].sort((a, b) => b.threads - a.threads);
  return c.json(leaderboard);
});
