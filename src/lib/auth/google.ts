import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import { siteUrl } from "@/lib/site";

/**
 * "Continue with Google" (OpenID Connect, authorization-code flow with PKCE).
 *
 * Uses the same Google OAuth client as Google Sheets (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET). In Google Cloud
 * Console → Credentials → that OAuth client, add the authorised redirect URI `${APP_URL}/api/auth/google/callback`.
 *
 * Safety:
 * - `state`, `nonce` and the PKCE verifier live in a short-lived, signed, HTTP-only cookie (10 minutes);
 * - the ID token's signature is checked against Google's published keys, plus issuer, audience, expiry and nonce;
 * - only Google-verified e-mail addresses are accepted.
 */

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export const GOOGLE_STATE_COOKIE = "mv_google_oauth";
export const GOOGLE_STATE_TTL = 10 * 60;

const env = (k: string) => process.env[k]?.trim() || undefined;
export const googleAuthConfigured = () => Boolean(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));
export const googleRedirectUri = () => `${siteUrl()}/api/auth/google/callback`;

export type GoogleIntent = "login" | "signup";
type StatePayload = { state: string; nonce: string; verifier: string; intent: GoogleIntent; next: string; industry: string };

function key() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET must be set (32+ characters)");
  return new TextEncoder().encode(secret);
}
const b64url = (b: Buffer) => b.toString("base64url");

/** Build the Google consent URL and the signed cookie value that must come back with the callback. */
export async function startGoogleAuth(input: { intent: GoogleIntent; next: string; industry: string }) {
  const p: StatePayload = { state: b64url(randomBytes(24)), nonce: b64url(randomBytes(24)), verifier: b64url(randomBytes(48)), ...input };
  const cookie = await new SignJWT({ ...p, typ: "google_oauth" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${GOOGLE_STATE_TTL}s`).setIssuer("multivoice").sign(key());
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: env("GOOGLE_CLIENT_ID") ?? "",
    redirect_uri: googleRedirectUri(),
    response_type: "code",
    scope: "openid email profile",
    state: p.state,
    nonce: p.nonce,
    code_challenge: b64url(createHash("sha256").update(p.verifier).digest()),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return { url: url.toString(), cookie };
}

export async function readGoogleState(cookie: string | undefined): Promise<StatePayload | null> {
  if (!cookie) return null;
  try {
    const { payload } = await jwtVerify(cookie, key(), { issuer: "multivoice", algorithms: ["HS256"] });
    if (payload.typ !== "google_oauth") return null;
    const { state, nonce, verifier, intent, next, industry } = payload as unknown as StatePayload;
    if (![state, nonce, verifier].every((v) => typeof v === "string" && v.length >= 20)) return null;
    return { state, nonce, verifier, intent: intent === "signup" ? "signup" : "login", next: String(next ?? ""), industry: String(industry ?? "") };
  } catch {
    return null;
  }
}

export type GoogleProfile = { sub: string; email: string; name: string };

export class GoogleAuthError extends Error {}

/** Exchange the code (with the PKCE verifier) and return the verified profile. Throws GoogleAuthError. */
export async function finishGoogleAuth(code: string, st: StatePayload): Promise<GoogleProfile> {
  let res: Response;
  try {
    res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: googleRedirectUri(),
        client_id: env("GOOGLE_CLIENT_ID") ?? "",
        client_secret: env("GOOGLE_CLIENT_SECRET") ?? "",
        code_verifier: st.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    throw new GoogleAuthError("Google could not be reached.");
  }
  const body = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!res.ok || !body.id_token) throw new GoogleAuthError(`Google refused the sign-in (${body.error ?? res.status}).`);
  let claims: Record<string, unknown>;
  try {
    ({ payload: claims } = await jwtVerify(body.id_token, JWKS, { issuer: ISSUERS, audience: env("GOOGLE_CLIENT_ID") }));
  } catch {
    throw new GoogleAuthError("Google's sign-in token could not be verified.");
  }
  if (claims.nonce !== st.nonce) throw new GoogleAuthError("Sign-in request mismatch. Please try again.");
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  if (!email || claims.email_verified !== true) throw new GoogleAuthError("This Google account has no verified e-mail address.");
  const name = (typeof claims.name === "string" && claims.name.trim()) || email.split("@")[0];
  return { sub: String(claims.sub ?? ""), email: email.slice(0, 160), name: name.slice(0, 120) };
}
