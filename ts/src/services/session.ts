import { SignJWT, jwtVerify } from "jose";
import { env } from "../config/env.js";

export const SESSION_COOKIE = "osw_session";
export const OAUTH_STATE_COOKIE = "osw_oauth_state";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface SessionPayload {
  sub: string;
  email: string | null;
  avatar_url: string | null;
}

function secretKey(): Uint8Array {
  return new TextEncoder().encode(env.DASHBOARD_JWT_SECRET);
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT({ email: payload.email, avatar_url: payload.avatar_url })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey());
}

export async function verifySession(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey());
    if (!payload.sub) {
      return null;
    }
    return {
      sub: payload.sub,
      email: typeof payload.email === "string" ? payload.email : null,
      avatar_url: typeof payload.avatar_url === "string" ? payload.avatar_url : null,
    };
  } catch {
    return null;
  }
}
