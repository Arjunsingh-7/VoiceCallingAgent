import { createSign } from "node:crypto";
import type { SheetsConfig } from "./config";

/**
 * Google Sheets without the googleapis package: plain fetch + node crypto.
 *
 * Two ways to authorise:
 *  - Service account (GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY): the customer shares
 *    their sheet with that e-mail address (Editor). Signed RS256 JWT → access token.
 *  - OAuth (GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET): "Connect with Google"; the refresh token is stored
 *    encrypted in the integration and exchanged for short-lived access tokens.
 *
 * Rows are upserted by Call ID (column A): the same call never produces two rows.
 */

export const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";

export class GoogleError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

const env = (k: string) => process.env[k]?.trim() || null;

export function googleServiceAccountEmail(): string | null {
  return env("GOOGLE_SERVICE_ACCOUNT_EMAIL") && env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY") ? env("GOOGLE_SERVICE_ACCOUNT_EMAIL") : null;
}

export function googleOAuthConfigured(): boolean {
  return Boolean(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));
}

/** A spreadsheet id from a pasted URL (…/spreadsheets/d/<id>/edit…) or the id itself. */
export function parseSpreadsheetId(input: string): string | null {
  const s = input.trim();
  const fromUrl = s.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,120})/);
  if (fromUrl) return fromUrl[1];
  return /^[A-Za-z0-9_-]{20,120}$/.test(s) ? s : null;
}

/** 'Sheet name'!A1 — quotes doubled, as Sheets A1 notation requires. */
export const sheetRange = (worksheet: string, a1: string) => `'${worksheet.replace(/'/g, "''")}'!${a1}`;

const b64url = (v: string | Buffer) => Buffer.from(v).toString("base64url");

/** Signed service-account assertion (pure: testable with any RSA key). */
export function buildServiceAccountJwt(email: string, privateKeyPem: string, scope = SHEETS_SCOPE, now = Math.floor(Date.now() / 1000)) {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: email, scope, aud: TOKEN_URL, iat: now, exp: now + 3600 }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${b64url(signer.sign(privateKeyPem))}`;
}

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

async function tokenRequest(form: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; refresh_token?: string; id_token?: string; error?: string; error_description?: string };
  if (!res.ok || !data.access_token) throw new GoogleError(`Google sign-in failed: ${data.error_description ?? data.error ?? res.status}`, res.status);
  return data;
}

/** An access token for this integration (cached until a minute before it expires). */
export async function getAccessToken(cfg: Pick<SheetsConfig, "auth" | "refreshToken">): Promise<string> {
  if (cfg.auth === "service_account") {
    const email = env("GOOGLE_SERVICE_ACCOUNT_EMAIL");
    const key = env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY")?.replace(/\\n/g, "\n");
    if (!email || !key) throw new GoogleError("The Google service account is not set up on this server.");
    const cached = tokenCache.get(`sa:${email}`);
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
    const t = await tokenRequest({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: buildServiceAccountJwt(email, key) });
    tokenCache.set(`sa:${email}`, { token: t.access_token!, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 });
    return t.access_token!;
  }
  if (!cfg.refreshToken) throw new GoogleError("Connect your Google account first.");
  if (!googleOAuthConfigured()) throw new GoogleError("Google sign-in is not set up on this server.");
  const cacheKey = `rt:${cfg.refreshToken.slice(-16)}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: cfg.refreshToken, client_id: env("GOOGLE_CLIENT_ID")!, client_secret: env("GOOGLE_CLIENT_SECRET")! });
  tokenCache.set(cacheKey, { token: t.access_token!, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 });
  if (tokenCache.size > 500) tokenCache.clear();
  return t.access_token!;
}

// ---------------------------------------------------------------- OAuth (Connect with Google)

export function googleAuthUrl(state: string, redirectUri: string) {
  const q = new URLSearchParams({
    client_id: env("GOOGLE_CLIENT_ID") ?? "",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: `${SHEETS_SCOPE} openid email`,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** Code → refresh token (+ the Google account's e-mail from the id token, received directly from Google). */
export async function exchangeGoogleCode(code: string, redirectUri: string): Promise<{ refreshToken: string; email: string | null }> {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: env("GOOGLE_CLIENT_ID") ?? "", client_secret: env("GOOGLE_CLIENT_SECRET") ?? "" });
  if (!t.refresh_token) throw new GoogleError("Google did not return offline access. Remove MultiVoice from your Google account's third-party access and connect again.");
  let email: string | null = null;
  try {
    const payload = JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string };
    email = typeof payload.email === "string" ? payload.email.slice(0, 200) : null;
  } catch {
    email = null;
  }
  return { refreshToken: t.refresh_token, email };
}

// ---------------------------------------------------------------- Sheets API

async function sheets<T>(token: string, method: "GET" | "PUT" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${SHEETS_API}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
    redirect: "error",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) {
    const msg = data?.error?.message ?? `HTTP ${res.status}`;
    if (res.status === 403 || res.status === 404) {
      throw new GoogleError(`Google Sheets refused access (${msg}). Share the sheet with ${googleServiceAccountEmail() ?? "the connected Google account"} as Editor, and check the spreadsheet id.`, res.status);
    }
    throw new GoogleError(`Google Sheets error: ${msg}`, res.status);
  }
  return data;
}

export async function spreadsheetInfo(cfg: SheetsConfig): Promise<{ title: string; worksheets: string[] }> {
  const token = await getAccessToken(cfg);
  const d = await sheets<{ properties?: { title?: string }; sheets?: { properties?: { title?: string } }[] }>(
    token, "GET", `${encodeURIComponent(cfg.spreadsheetId)}?fields=properties.title,sheets.properties.title`,
  );
  return { title: d.properties?.title ?? "Spreadsheet", worksheets: (d.sheets ?? []).map((s) => s.properties?.title ?? "").filter(Boolean) };
}

/** Index (0-based) of the data row whose column A equals key, or -1. Row 0 is the header. Pure. */
export function findRowIndex(columnA: unknown[][] | undefined, key: string): number {
  const rows = columnA ?? [];
  for (let i = 1; i < rows.length; i++) if (String(rows[i]?.[0] ?? "") === key) return i;
  return -1;
}

const cell = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

/**
 * Upsert one record: the header row is (re)written when it differs, then the row whose column A holds
 * `values[0]` (the Call ID) is updated, or a new row is appended. Returns what happened.
 */
export async function upsertSheetRow(cfg: SheetsConfig, header: string[], values: unknown[]): Promise<"updated" | "appended"> {
  const token = await getAccessToken(cfg);
  const id = encodeURIComponent(cfg.spreadsheetId);
  const row = values.map(cell);
  const head = await sheets<{ values?: unknown[][] }>(token, "GET", `${id}/values/${encodeURIComponent(sheetRange(cfg.worksheet, "1:1"))}`);
  const currentHeader = (head.values?.[0] ?? []).map(cell);
  if (currentHeader.join("\u0001") !== header.join("\u0001")) {
    await sheets(token, "PUT", `${id}/values/${encodeURIComponent(sheetRange(cfg.worksheet, "A1"))}?valueInputOption=RAW`, { values: [header] });
  }
  const colA = await sheets<{ values?: unknown[][] }>(token, "GET", `${id}/values/${encodeURIComponent(sheetRange(cfg.worksheet, "A:A"))}`);
  const at = findRowIndex(colA.values, row[0]);
  if (at > 0) {
    await sheets(token, "PUT", `${id}/values/${encodeURIComponent(sheetRange(cfg.worksheet, `A${at + 1}`))}?valueInputOption=RAW`, { values: [row] });
    return "updated";
  }
  await sheets(token, "POST", `${id}/values/${encodeURIComponent(sheetRange(cfg.worksheet, "A1"))}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: [row] });
  return "appended";
}
