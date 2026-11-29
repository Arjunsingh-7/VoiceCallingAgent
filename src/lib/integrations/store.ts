import "server-only";
import { z } from "zod";
import { sendWebhook } from "../automation/deliver";
import { UnsafeUrlError, checkUrlFormat } from "../automation/safe-url";
import { randomToken } from "../crypto";
import { AUTOMATION_EVENTS, type AutomationEvent } from "../intel/types";
import type { TenantDb } from "../tenant";
import { openConfig, sealConfig, type SheetsConfig, type WebhookConfig } from "./config";
import { GoogleError, googleOAuthConfigured, googleServiceAccountEmail, parseSpreadsheetId, spreadsheetInfo } from "./google-sheets";

export { googleOAuthConfigured, googleServiceAccountEmail } from "./google-sheets";

/**
 * Integrations of one workspace (n8n / webhooks, Google Sheets). Secrets are stored encrypted and never
 * leave the server: views carry only masked targets and "secret set" flags. The plain webhook secret is
 * returned once, when it is created or rotated, so it can be pasted into n8n.
 */

type OrgRef = { id: number; db: TenantDb };

export class IntegrationError extends Error {}

export type IntegrationView = {
  id: string;
  type: "n8n" | "webhook" | "google_sheets";
  name: string;
  events: AutomationEvent[];
  active: boolean;
  createdAt: Date;
  lastSuccessAt: Date | null;
  lastFailureAt: Date | null;
  lastError: string | null;
  /** "hooks.example.com/•••" or "Spreadsheet → Sheet1". */
  target: string;
  webhook?: { host: string; secretSet: boolean; mapping: Record<string, string> };
  sheets?: { auth: "service_account" | "oauth"; spreadsheetId: string; worksheet: string; columns: string[]; googleConnected: boolean; googleEmail: string | null };
};

export const DEFAULT_SHEETS_EVENTS: AutomationEvent[] = ["call.completed", "conversation.verified"];

const cleanEvents = (events: string[]) => [...new Set(events.filter((e): e is AutomationEvent => (AUTOMATION_EVENTS as readonly string[]).includes(e)))];

function view(i: { id: string; type: string; name: string; events: string[]; active: boolean; createdAt: Date; lastSuccessAt: Date | null; lastFailureAt: Date | null; lastError: string | null; configEnc: string; mapping: unknown }): IntegrationView {
  const cfg = openConfig(i.configEnc);
  const base = {
    id: i.id, type: i.type as IntegrationView["type"], name: i.name, events: cleanEvents(i.events), active: i.active, createdAt: i.createdAt,
    lastSuccessAt: i.lastSuccessAt, lastFailureAt: i.lastFailureAt, lastError: i.lastError,
  };
  if (cfg?.kind === "webhook") {
    let host = "";
    try {
      host = new URL(cfg.url).host;
    } catch {
      host = "invalid URL";
    }
    return { ...base, target: `${host}/•••`, webhook: { host, secretSet: Boolean(cfg.secret), mapping: (i.mapping as Record<string, string> | null) ?? {} } };
  }
  if (cfg?.kind === "google_sheets") {
    const columns = ((i.mapping as { columns?: string[] } | null)?.columns ?? []).filter((c) => typeof c === "string");
    return {
      ...base,
      target: cfg.spreadsheetId ? `Sheet ${cfg.spreadsheetId.slice(0, 6)}… → ${cfg.worksheet}` : "No spreadsheet chosen yet",
      sheets: { auth: cfg.auth, spreadsheetId: cfg.spreadsheetId, worksheet: cfg.worksheet, columns, googleConnected: Boolean(cfg.refreshToken), googleEmail: cfg.googleEmail ?? null },
    };
  }
  return { ...base, target: "Settings unreadable — save again" };
}

export async function listIntegrations(db: TenantDb): Promise<IntegrationView[]> {
  const rows = await db.integration.findMany({ where: { deletedAt: null }, orderBy: { createdAt: "asc" } });
  return rows.map(view);
}

async function own(db: TenantDb, id: string, types: string[]) {
  if (!z.string().uuid().safeParse(id).success) throw new IntegrationError("Integration not found.");
  const i = await db.integration.findUnique({ where: { id } });
  if (!i || i.deletedAt || !types.includes(i.type)) throw new IntegrationError("Integration not found.");
  return i;
}

const MappingSchema = z.record(z.string().trim().min(1).max(60).regex(/^[\w.-]+$/, "Mapping keys: letters, numbers, _ . -"), z.string().trim().min(1).max(120).regex(/^[\w.]+$/, "Mapping paths look like data.callId"));

export async function saveWebhookIntegration(
  org: OrgRef,
  input: { id?: string; name: string; url: string; events: AutomationEvent[]; mapping?: Record<string, string> | null; active: boolean; rotateSecret?: boolean },
): Promise<{ id: string; secret?: string }> {
  const name = input.name.trim().slice(0, 80) || "n8n workflow";
  let url: string;
  try {
    url = checkUrlFormat(input.url).toString();
  } catch (e) {
    throw new IntegrationError(e instanceof UnsafeUrlError ? e.message : "Enter a valid https URL.");
  }
  const events = cleanEvents(input.events);
  if (!events.length) throw new IntegrationError("Choose at least one event.");
  let mapping: Record<string, string> | null = null;
  if (input.mapping && Object.keys(input.mapping).length) {
    if (Object.keys(input.mapping).length > 40) throw new IntegrationError("Up to 40 mapped fields.");
    const m = MappingSchema.safeParse(input.mapping);
    if (!m.success) throw new IntegrationError(m.error.issues[0]?.message ?? "Invalid payload mapping.");
    mapping = m.data;
  }
  if (input.id) {
    const existing = await own(org.db, input.id, ["n8n", "webhook"]);
    const old = openConfig(existing.configEnc);
    const rotate = Boolean(input.rotateSecret) || !(old?.kind === "webhook" && old.secret);
    const secret = rotate ? randomToken(32) : (old as WebhookConfig).secret;
    await org.db.integration.update({
      where: { id: existing.id },
      data: { name, events, mapping: mapping ?? {}, active: input.active, configEnc: sealConfig({ kind: "webhook", url, secret }) },
    });
    return rotate ? { id: existing.id, secret } : { id: existing.id };
  }
  const secret = randomToken(32);
  const created = await org.db.integration.create({
    data: { type: "n8n", name, events, mapping: mapping ?? {}, active: input.active, configEnc: sealConfig({ kind: "webhook", url, secret }) } as never,
  });
  return { id: created.id, secret };
}

/** Column keys a sheet may use: base columns + q_<question key>. */
const COLUMN_KEY = /^(call_id|date|customer_name|phone|agent|questionnaire|lead_status|lead_score|verification|summary|recording|call_link|q_[a-z0-9_]{1,40})$/;

export async function saveSheetsIntegration(
  org: OrgRef,
  input: { id?: string; name: string; auth: "service_account" | "oauth"; spreadsheetId: string; worksheet: string; columns: string[]; events: AutomationEvent[]; active: boolean },
): Promise<{ id: string }> {
  const name = input.name.trim().slice(0, 80) || "Google Sheets";
  const spreadsheetId = parseSpreadsheetId(input.spreadsheetId);
  if (!spreadsheetId) throw new IntegrationError("Paste the spreadsheet's link or id.");
  const worksheet = input.worksheet.trim().slice(0, 100);
  if (!worksheet) throw new IntegrationError("Choose a worksheet (tab).");
  const columns = [...new Set(["call_id", ...input.columns.map((c) => c.trim()).filter((c) => COLUMN_KEY.test(c))])].slice(0, 80);
  const events = cleanEvents(input.events.length ? input.events : DEFAULT_SHEETS_EVENTS);
  if (input.auth === "service_account" && !googleServiceAccountEmail()) throw new IntegrationError("The Google service account is not set up on this server. Use Connect with Google, or ask the administrator to add it.");
  let refreshToken: string | null = null;
  let googleEmail: string | null = null;
  let existingId: string | undefined;
  if (input.id) {
    const existing = await own(org.db, input.id, ["google_sheets"]);
    existingId = existing.id;
    const old = openConfig(existing.configEnc);
    if (old?.kind === "google_sheets") {
      refreshToken = old.refreshToken ?? null;
      googleEmail = old.googleEmail ?? null;
    }
  }
  if (input.auth === "oauth" && !refreshToken) throw new IntegrationError("Connect your Google account first.");
  const cfg: SheetsConfig = { kind: "google_sheets", auth: input.auth, spreadsheetId, worksheet, refreshToken: input.auth === "oauth" ? refreshToken : null, googleEmail: input.auth === "oauth" ? googleEmail : null };
  const data = { name, events, active: input.active, mapping: { columns }, configEnc: sealConfig(cfg) };
  if (existingId) {
    await org.db.integration.update({ where: { id: existingId }, data });
    return { id: existingId };
  }
  const created = await org.db.integration.create({ data: { type: "google_sheets", ...data } as never });
  return { id: created.id };
}

/** A real round trip: a signed ping to the webhook (2xx needed) or reading the spreadsheet (200 needed). */
export async function testIntegration(org: OrgRef, id: string): Promise<{ ok: boolean; message: string }> {
  const i = await own(org.db, id, ["n8n", "webhook", "google_sheets"]);
  const cfg = openConfig(i.configEnc);
  if (!cfg) return { ok: false, message: "The saved settings could not be read. Save the integration again." };
  if (cfg.kind === "webhook") {
    const pingId = `test-${randomToken(9)}`;
    const out = await sendWebhook(cfg, "integration.test", pingId, {
      event: "integration.test", id: pingId, occurredAt: new Date().toISOString(),
      data: { message: "Test from MultiVoice. If you can read this, the webhook works.", integration: i.name },
    });
    return out.ok ? { ok: true, message: `Delivered: the receiver answered HTTP ${out.code} in ${out.durationMs} ms.` } : { ok: false, message: `Not delivered: ${out.error}` };
  }
  try {
    const info = await spreadsheetInfo(cfg);
    if (!info.worksheets.includes(cfg.worksheet)) return { ok: false, message: `Connected to "${info.title}", but it has no tab named "${cfg.worksheet}". Tabs: ${info.worksheets.join(", ")}.` };
    return { ok: true, message: `Connected to "${info.title}" → ${cfg.worksheet}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Google Sheets is not reachable." };
  }
}

/** Soft delete; anything still waiting to be sent to it is cancelled (kept in the log). */
export async function deleteIntegration(org: OrgRef, id: string): Promise<void> {
  const i = await own(org.db, id, ["n8n", "webhook", "google_sheets"]);
  await org.db.integration.update({ where: { id: i.id }, data: { deletedAt: new Date(), active: false } });
  await org.db.automationLog.updateMany({ where: { integrationId: i.id, status: { in: ["queued", "retrying"] } }, data: { status: "failed", error: "Integration deleted" } });
}

export async function listWorksheets(org: OrgRef, input: { integrationId?: string; spreadsheetId: string; auth: "service_account" | "oauth" }): Promise<string[]> {
  const spreadsheetId = parseSpreadsheetId(input.spreadsheetId);
  if (!spreadsheetId) throw new IntegrationError("Paste the spreadsheet's link or id.");
  let refreshToken: string | null = null;
  if (input.auth === "oauth") {
    if (!input.integrationId) throw new IntegrationError("Connect your Google account first.");
    const i = await own(org.db, input.integrationId, ["google_sheets"]);
    const cfg = openConfig(i.configEnc);
    refreshToken = cfg?.kind === "google_sheets" ? cfg.refreshToken ?? null : null;
    if (!refreshToken) throw new IntegrationError("Connect your Google account first.");
  } else if (!googleServiceAccountEmail()) {
    throw new IntegrationError("The Google service account is not set up on this server.");
  }
  try {
    return (await spreadsheetInfo({ kind: "google_sheets", auth: input.auth, spreadsheetId, worksheet: "", refreshToken })).worksheets;
  } catch (e) {
    throw new IntegrationError(e instanceof GoogleError ? e.message : "Could not read the spreadsheet.");
  }
}

export async function integrationHealth(db: TenantDb, id: string) {
  if (!z.string().uuid().safeParse(id).success) return { success24h: 0, failed24h: 0, lastSuccessAt: null, lastError: null };
  const since = new Date(Date.now() - 86_400_000);
  const [ok, failed, i] = await Promise.all([
    db.automationLog.count({ where: { integrationId: id, status: "success", updatedAt: { gte: since } } }),
    db.automationLog.count({ where: { integrationId: id, status: "failed", updatedAt: { gte: since } } }),
    db.integration.findUnique({ where: { id }, select: { lastSuccessAt: true, lastError: true } }),
  ]);
  return { success24h: ok, failed24h: failed, lastSuccessAt: i?.lastSuccessAt ?? null, lastError: i?.lastError ?? null };
}

/** OAuth callback: store the Google refresh token (encrypted) on an existing or a new draft Sheets integration. */
export async function storeGoogleConnection(org: OrgRef, input: { integrationId?: string | null; refreshToken: string; email: string | null }): Promise<string> {
  if (input.integrationId) {
    const i = await own(org.db, input.integrationId, ["google_sheets"]);
    const old = openConfig(i.configEnc);
    const base = old?.kind === "google_sheets" ? old : { kind: "google_sheets" as const, spreadsheetId: "", worksheet: "Sheet1" };
    await org.db.integration.update({ where: { id: i.id }, data: { configEnc: sealConfig({ ...base, kind: "google_sheets", auth: "oauth", refreshToken: input.refreshToken, googleEmail: input.email }) } });
    return i.id;
  }
  const created = await org.db.integration.create({
    data: {
      type: "google_sheets", name: "Google Sheets", events: DEFAULT_SHEETS_EVENTS, active: false, mapping: { columns: [] },
      configEnc: sealConfig({ kind: "google_sheets", auth: "oauth", spreadsheetId: "", worksheet: "Sheet1", refreshToken: input.refreshToken, googleEmail: input.email }),
    } as never,
  });
  return created.id;
}

export const googleSetup = () => ({ serviceAccountEmail: googleServiceAccountEmail(), oauth: googleOAuthConfigured() });
