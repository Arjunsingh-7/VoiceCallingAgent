import "server-only";
import { prisma } from "../db";
import { exportRows } from "../exports/rows";
import { openConfig, type SheetsConfig, type WebhookConfig } from "../integrations/config";
import { upsertSheetRow } from "../integrations/google-sheets";
import { syncConsultationToSheet } from "../consultations";
import { mapPayload, nextRetryDelayMs, retryableStatus, signBody } from "../integrations/webhook";
import { forOrg } from "../tenant";
import { assertPublicHttpsUrl } from "./safe-url";
import { runAfterResponse } from "./schedule";

/**
 * Delivers the outbox (AutomationLog) to n8n / webhooks / Google Sheets.
 * - Rows are claimed atomically (queued|retrying → running) so two runners never send the same row.
 * - Webhooks are HMAC-signed and sent only to public https addresses (DNS checked on every send).
 * - Failures are retried with back-off (1 m, 5 m, 30 m, 2 h, 6 h); after 6 attempts the row is "failed".
 * - A row is "success" only after the receiver answered 2xx (or Google confirmed the write).
 */

const STALE_RUNNING_MS = 5 * 60_000;

type Outcome = { ok: boolean; code?: number | null; error?: string | null; retryable: boolean; durationMs: number; note?: string };

/** Test-only switches (never reachable from saved configuration). */
const testOverrides: { allowPrivate: boolean; fetchImpl: typeof fetch | null } = { allowPrivate: false, fetchImpl: null };
export function __setDeliveryOverridesForTests(o: Partial<typeof testOverrides>) {
  if (process.env.NODE_ENV !== "test" && !process.env.VITEST) throw new Error("test only");
  Object.assign(testOverrides, o);
}

export async function sendWebhook(cfg: WebhookConfig, event: string, deliveryId: string, body: Record<string, unknown>): Promise<Outcome> {
  const started = Date.now();
  try {
    if (!testOverrides.allowPrivate) await assertPublicHttpsUrl(cfg.url);
    const json = JSON.stringify(body);
    const ts = Math.floor(Date.now() / 1000);
    const res = await (testOverrides.fetchImpl ?? fetch)(cfg.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "MultiVoice-Webhooks/1.0",
        "X-MultiVoice-Event": event,
        "X-MultiVoice-Delivery": deliveryId,
        "X-MultiVoice-Timestamp": String(ts),
        "X-MultiVoice-Signature": signBody(cfg.secret, ts, json),
      },
      body: json,
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    const durationMs = Date.now() - started;
    if (res.status >= 200 && res.status < 300) return { ok: true, code: res.status, retryable: false, durationMs };
    const text = (await res.text().catch(() => "")).slice(0, 300);
    return { ok: false, code: res.status, error: `HTTP ${res.status}${text ? `: ${text}` : ""}`, retryable: retryableStatus(res.status), durationMs };
  } catch (e) {
    const msg = e instanceof Error ? (e.name === "TimeoutError" ? "No answer within 10 seconds" : e.message) : "Network error";
    // An unsafe / unresolvable URL will not fix itself by retrying quickly, but DNS can be temporary: retry.
    return { ok: false, code: null, error: msg.slice(0, 300), retryable: true, durationMs: Date.now() - started };
  }
}

/** The call an event is about (payloads carry callId; call_id / call.id are accepted too). */
export function callIdOf(payload: unknown): number | null {
  const data = ((payload as { data?: unknown })?.data ?? payload) as Record<string, unknown> | undefined;
  const conversation = data?.conversation as { call?: { id?: unknown } } | undefined;
  const raw = data?.callId ?? data?.call_id ?? (data?.call as { id?: unknown } | undefined)?.id ?? conversation?.call?.id;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Upsert the call's row (by Call ID) into the configured sheet. */
export async function syncCallToSheet(organizationId: number, cfg: SheetsConfig, columns: string[] | null, callId: number): Promise<Outcome> {
  const started = Date.now();
  try {
    if (!cfg.spreadsheetId || !cfg.worksheet) return { ok: false, error: "Choose a spreadsheet and worksheet first.", retryable: false, durationMs: 0 };
    const { columns: all, rows } = await exportRows(forOrg(organizationId), { callIds: [callId] }, { limit: 1 });
    if (!rows.length) return { ok: true, retryable: false, durationMs: Date.now() - started, note: "Nothing to sync yet for this call." };
    const wanted = columns?.length ? columns : all.map((c) => c.key);
    const keys = ["call_id", ...wanted.filter((k) => k !== "call_id")];
    const byKey = new Map(all.map((c) => [c.key, c.label]));
    const header = keys.map((k) => byKey.get(k) ?? k.replace(/^q_/, ""));
    const result = await upsertSheetRow(cfg, header, keys.map((k) => rows[0][k] ?? ""));
    return { ok: true, code: 200, retryable: false, durationMs: Date.now() - started, note: result === "updated" ? "Row updated" : "Row added" };
  } catch (e) {
    const status = (e as { status?: number }).status;
    return { ok: false, code: status ?? null, error: (e instanceof Error ? e.message : "Google Sheets error").slice(0, 300), retryable: !status || retryableStatus(status), durationMs: Date.now() - started };
  }
}

/** A consultation (name, mobile, preferred time …) → its own row, keyed by Consultation ID. */
async function consultationToSheet(organizationId: number, cfg: SheetsConfig, payload: unknown): Promise<Outcome> {
  const started = Date.now();
  const id = Number(((payload as { data?: { consultationId?: unknown } })?.data ?? {}).consultationId);
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: true, retryable: false, durationMs: 0, note: "No consultation in this event." };
  if (!cfg.spreadsheetId || !cfg.worksheet) return { ok: false, error: "Choose a spreadsheet and worksheet first.", retryable: false, durationMs: 0 };
  try {
    const result = await syncConsultationToSheet(organizationId, cfg, id);
    if (result === "missing") return { ok: true, retryable: false, durationMs: Date.now() - started, note: "The consultation was deleted." };
    return { ok: true, code: 200, retryable: false, durationMs: Date.now() - started, note: result === "updated" ? "Row updated" : "Row added" };
  } catch (e) {
    const status = (e as { status?: number }).status;
    return { ok: false, code: status ?? null, error: (e instanceof Error ? e.message : "Google Sheets error").slice(0, 300), retryable: !status || retryableStatus(status), durationMs: Date.now() - started };
  }
}

async function deliverOne(row: { id: string; organizationId: number; event: string; idempotencyKey: string; payload: unknown; integration: { type: string; configEnc: string; mapping: unknown; active: boolean; deletedAt: Date | null } }): Promise<Outcome> {
  const i = row.integration;
  if (!i.active || i.deletedAt) return { ok: false, error: "The integration is switched off.", retryable: false, durationMs: 0 };
  const cfg = openConfig(i.configEnc);
  if (!cfg) return { ok: false, error: "The integration's saved settings could not be read. Save it again.", retryable: false, durationMs: 0 };
  if (cfg.kind === "webhook") {
    const body = mapPayload(row.payload as Record<string, unknown>, (i.mapping as Record<string, string> | null) ?? null);
    return sendWebhook(cfg, row.event, row.idempotencyKey, body);
  }
  if (row.event.startsWith("consultation.")) return consultationToSheet(row.organizationId, cfg, row.payload);
  const callId = callIdOf(row.payload);
  if (!callId) return { ok: true, retryable: false, durationMs: 0, note: "No call in this event; nothing to write to the sheet." };
  const cols = ((i.mapping as { columns?: unknown } | null)?.columns ?? null) as string[] | null;
  return syncCallToSheet(row.organizationId, cfg, Array.isArray(cols) ? cols : null, callId);
}

/** Send what is due (all workspaces). Returns how many rows were handled. */
export async function processAutomationQueue(limit = 20): Promise<{ processed: number }> {
  const now = new Date();
  await prisma.automationLog.updateMany({ where: { status: "running", updatedAt: { lt: new Date(now.getTime() - STALE_RUNNING_MS) } }, data: { status: "retrying", nextAttemptAt: now } });
  const due = await prisma.automationLog.findMany({
    where: { status: { in: ["queued", "retrying"] }, nextAttemptAt: { lte: now } },
    orderBy: { nextAttemptAt: "asc" },
    take: Math.min(Math.max(limit, 1), 200),
    select: { id: true, status: true },
  });
  let processed = 0;
  for (const d of due) {
    const claim = await prisma.automationLog.updateMany({ where: { id: d.id, status: d.status }, data: { status: "running", attempts: { increment: 1 } } });
    if (claim.count !== 1) continue;
    const row = await prisma.automationLog.findUnique({
      where: { id: d.id },
      select: { id: true, organizationId: true, integrationId: true, event: true, idempotencyKey: true, payload: true, attempts: true, integration: { select: { type: true, configEnc: true, mapping: true, active: true, deletedAt: true } } },
    });
    if (!row) continue;
    const out = await deliverOne(row);
    processed++;
    const at = new Date();
    if (out.ok) {
      await prisma.automationLog.update({ where: { id: row.id }, data: { status: "success", responseCode: out.code ?? null, error: out.note ?? null, durationMs: out.durationMs } });
      await prisma.integration.update({ where: { id: row.integrationId }, data: { lastSuccessAt: at } });
    } else {
      const delay = out.retryable ? nextRetryDelayMs(row.attempts) : null;
      await prisma.automationLog.update({
        where: { id: row.id },
        data: { status: delay === null ? "failed" : "retrying", nextAttemptAt: delay === null ? at : new Date(at.getTime() + delay), responseCode: out.code ?? null, error: out.error ?? "Failed", durationMs: out.durationMs },
      });
      await prisma.integration.update({ where: { id: row.integrationId }, data: { lastFailureAt: at, lastError: `${row.event}: ${out.error ?? "Failed"}`.slice(0, 500) } });
    }
  }
  return { processed };
}

/** Deliver what was just queued, right after the current response (the cron tick catches anything left). */
export function kickAutomation(): void {
  runAfterResponse("automation", () => processAutomationQueue(20));
}
