import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "./session";

type SessionUser = { id: number; organizationId: number; role: "SUPER_ADMIN" | "MANAGER" | "AGENT" | "VIEWER"; name: string; sessionVersion: number };

/** Sign the user in: a fresh session cookie (HTTP-only, Secure in production). Server code only — never a server action. */
export async function issueSession(user: SessionUser) {
  (await cookies()).set(SESSION_COOKIE, await sessionToken(user), sessionCookieOptions);
}

/** The signed session token, for route handlers that set the cookie on their own response. */
export const sessionToken = (user: SessionUser) =>
  signSession({ sub: String(user.id), org: user.organizationId, role: user.role, name: user.name, v: user.sessionVersion });

/** Only redirect back inside the portal (prevents open redirects, incl. "/\\evil.com"). */
export function safeNext(next: unknown) {
  return typeof next === "string" && /^\/app(\/[^\s\\]*)?$/.test(next) && !next.includes("//") ? next : "/app";
}
