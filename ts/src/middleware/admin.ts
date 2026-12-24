import { env } from "../config/env.js";

export function isConfiguredAdmin(login: string): boolean {
  const admins = env.CONFIGURED_ADMINS.split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(login.toLowerCase());
}
