import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signed OAuth `state`: which workspace, user and integration started "Connect with Google", plus a nonce
 * that must match an HttpOnly cookie (so a state cannot be replayed from another browser) and an expiry.
 */

export type OAuthState = { o: number; u: number; i?: string | null; n: string; exp: number };

function key(secret = process.env.AUTH_SECRET ?? "") {
  if (secret.length < 32) throw new Error("AUTH_SECRET must be set (32+ characters)");
  return createHash("sha256").update(`mv-google-oauth:${secret}`).digest();
}

export function signState(s: OAuthState, secret?: string) {
  const payload = Buffer.from(JSON.stringify(s)).toString("base64url");
  const sig = createHmac("sha256", key(secret)).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function readState(token: string | null | undefined, nonce: string | null | undefined, now = Date.now(), secret?: string): OAuthState | null {
  if (!token || !nonce) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const want = Buffer.from(createHmac("sha256", key(secret)).update(payload).digest("base64url"));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as OAuthState;
    if (typeof s.o !== "number" || typeof s.u !== "number" || typeof s.n !== "string" || typeof s.exp !== "number") return null;
    if (s.exp < now) return null;
    const a = Buffer.from(s.n);
    const b = Buffer.from(nonce);
    return a.length === b.length && timingSafeEqual(a, b) ? s : null;
  } catch {
    return null;
  }
}

export const OAUTH_COOKIE = "mv_google_oauth";
export const OAUTH_COOKIE_PATH = "/api/integrations/google/oauth";
