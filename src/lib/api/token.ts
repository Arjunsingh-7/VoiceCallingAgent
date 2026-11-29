import { createHash, randomBytes } from "node:crypto";

/**
 * Workspace API tokens: `mv_<prefix>_<secret>`. Only the SHA-256 hash of the whole token is stored, plus
 * the prefix (to recognise it in the list). Pure functions (unit-tested).
 */

export const TOKEN_SCOPES = ["read", "write"] as const;
export type TokenScope = (typeof TOKEN_SCOPES)[number];

const TOKEN_RE = /^mv_([A-Za-z0-9]{8})_([A-Za-z0-9_-]{32,64})$/;

export function newApiToken(): { token: string; prefix: string; hash: string } {
  const prefix = randomBytes(6).toString("base64url").replace(/[^A-Za-z0-9]/g, "").padEnd(8, "x").slice(0, 8);
  const token = `mv_${prefix}_${randomBytes(32).toString("base64url")}`;
  return { token, prefix, hash: hashToken(token) };
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** The token from an Authorization header, or null when it is not a well-formed MultiVoice token. */
export function parseBearer(header: string | null | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!m) return null;
  return TOKEN_RE.test(m[1]) ? m[1] : null;
}

/** read allows GET/HEAD; write allows everything. */
export const scopeAllows = (scopes: string[], write: boolean) => (write ? scopes.includes("write") : scopes.includes("read") || scopes.includes("write"));

/** Browser requests that change data must come from this site (same check as the middleware). */
export function sameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export const isWriteMethod = (method: string) => !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
