import "server-only";
import type { Prisma } from "@prisma/client";
import type { ConversationFilters } from "../intel/types";
import { siteUrl } from "../site";
import type { TenantDb } from "../tenant";

/**
 * One row per analysed call (a call with a CallAnalysis or extracted answers): customer, agent, lead result,
 * verification and one column per question. Shared by Excel / CSV exports, Google Sheets sync and the
 * REST API. Only current answers are used (superseded versions stay in history).
 */

export const MAX_EXPORT_ROWS = 50_000;

export type ExportColumn = { key: string; label: string };

export const BASE_COLUMNS: ExportColumn[] = [
  { key: "call_id", label: "Call ID" },
  { key: "date", label: "Call date" },
  { key: "customer_name", label: "Customer name" },
  { key: "phone", label: "Phone" },
  { key: "agent", label: "Agent" },
  { key: "questionnaire", label: "Questionnaire" },
  { key: "lead_status", label: "Lead status" },
  { key: "lead_score", label: "Lead score" },
  { key: "verification", label: "Verification" },
  { key: "summary", label: "Summary" },
  { key: "recording", label: "Recording" },
  { key: "call_link", label: "Call link" },
];

/** Question columns are keyed q_<fieldKey> so they never collide with the base columns. */
export const questionColumnKey = (fieldKey: string) => `q_${fieldKey}`;

/** A stored answer as text (normalised value when present, otherwise the customer's own words). */
export function displayValue(normalized: unknown, original: string | null | undefined): string {
  if (normalized === null || normalized === undefined || normalized === "") return (original ?? "").trim();
  if (typeof normalized === "boolean") return normalized ? "Yes" : "No";
  if (Array.isArray(normalized)) return normalized.map((v) => displayValue(v, "")).filter(Boolean).join(", ");
  if (typeof normalized === "object") {
    const o = normalized as Record<string, unknown>;
    if (typeof o.display === "string") return o.display;
    if ("value" in o) return displayValue(o.value, original);
    return JSON.stringify(normalized);
  }
  return String(normalized);
}

/** all verified → "verified"; some verified / extracted → "partial"; nothing usable → "none". Pure. */
export function verificationOf(statuses: string[]): "verified" | "partial" | "none" {
  if (!statuses.length) return "none";
  if (statuses.every((s) => s === "verified")) return "verified";
  return statuses.some((s) => s === "verified" || s === "extracted") ? "partial" : "none";
}

const day = (s: string | undefined, plusDays = 0) => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + plusDays * 86_400_000);
};

/** Prisma filter for ConversationFilters (calls). Exported for counts and the REST API. */
export function callWhere(f: ConversationFilters): Prisma.CallWhereInput {
  const and: Prisma.CallWhereInput[] = [{ isTest: false }, { OR: [{ analysis: { isNot: null } }, { answers: { some: {} } }] }];
  const q = f.q?.trim().slice(0, 80);
  if (q) {
    const digits = q.replace(/\D/g, "");
    and.push({
      OR: [
        { contact: { name: { contains: q, mode: "insensitive" } } },
        ...(digits.length >= 3 ? [{ contact: { phone: { contains: digits } } }, { fromNumber: { contains: digits } }, { toNumber: { contains: digits } }] : []),
      ],
    });
  }
  const from = day(f.from);
  const to = day(f.to, 1);
  if (from) and.push({ startedAt: { gte: from } });
  if (to) and.push({ startedAt: { lt: to } });
  if (f.agentId) and.push({ agentId: f.agentId });
  if (f.questionnaireId) and.push({ OR: [{ analysis: { questionnaireId: f.questionnaireId } }, { answers: { some: { questionnaireId: f.questionnaireId } } }] });
  if (f.leadStatus) and.push({ analysis: { leadStatus: f.leadStatus } });
  if (f.verification) and.push({ answers: { some: { supersededAt: null, status: f.verification } } });
  if (f.verifiedOnly) and.push({ answers: { some: { supersededAt: null, status: "verified" } } });
  if (f.callIds?.length) and.push({ id: { in: f.callIds.filter((n) => Number.isSafeInteger(n)).slice(0, 5000) } });
  return { AND: and };
}

const callInclude = {
  contact: { select: { name: true, phone: true } },
  agent: { select: { name: true } },
  analysis: { select: { leadStatus: true, leadScore: true, summary: true, questionnaireId: true, questionnaire: { select: { name: true } } } },
  answers: {
    where: { supersededAt: null },
    orderBy: { createdAt: "asc" as const },
    select: {
      id: true, fieldKey: true, fieldId: true, questionnaireId: true, originalText: true, normalizedValue: true, confidence: true, status: true,
      source: true, evidence: true, verifiedAt: true, createdAt: true, questionnaire: { select: { name: true } }, field: { select: { label: true } },
    },
  },
} satisfies Prisma.CallInclude;

async function loadCalls(db: TenantDb, filters: ConversationFilters, limit: number) {
  return db.call.findMany({ where: callWhere(filters), include: callInclude, orderBy: { startedAt: "desc" }, take: Math.min(limit, MAX_EXPORT_ROWS) });
}
type LoadedCall = Awaited<ReturnType<typeof loadCalls>>[number];

/** Latest current answer per field (verifiedOnly: only verified ones). */
function answersByKey(c: LoadedCall, verifiedOnly?: boolean) {
  const m = new Map<string, LoadedCall["answers"][number]>();
  for (const a of c.answers) if (!verifiedOnly || a.status === "verified") m.set(a.fieldKey, a);
  return m;
}

/** Question columns for the questionnaires these calls used, in builder order. */
async function questionColumns(db: TenantDb, calls: LoadedCall[]): Promise<ExportColumn[]> {
  const ids = new Set<string>();
  const seenKeys = new Map<string, string>();
  for (const c of calls) {
    if (c.analysis?.questionnaireId) ids.add(c.analysis.questionnaireId);
    for (const a of c.answers) {
      if (a.questionnaireId) ids.add(a.questionnaireId);
      if (!seenKeys.has(a.fieldKey)) seenKeys.set(a.fieldKey, a.field?.label ?? a.fieldKey);
    }
  }
  const cols: ExportColumn[] = [];
  const used = new Set<string>();
  if (ids.size) {
    const fields = await db.questionnaireField.findMany({
      where: { questionnaireId: { in: [...ids] }, deletedAt: null },
      orderBy: [{ questionnaireId: "asc" }, { position: "asc" }],
      select: { key: true, label: true },
    });
    for (const f of fields) {
      if (used.has(f.key)) continue;
      used.add(f.key);
      cols.push({ key: questionColumnKey(f.key), label: f.label });
    }
  }
  // Answers to questions that were later removed from the questionnaire are still exported.
  for (const [key, label] of seenKeys) {
    if (used.has(key)) continue;
    used.add(key);
    cols.push({ key: questionColumnKey(key), label });
  }
  return cols;
}

export async function exportRows(db: TenantDb, filters: ConversationFilters, opts: { limit?: number } = {}) {
  const calls = await loadCalls(db, filters, opts.limit ?? MAX_EXPORT_ROWS);
  const qcols = await questionColumns(db, calls);
  const site = siteUrl();
  const rows = calls.map((c) => {
    const current = answersByKey(c, filters.verifiedOnly);
    const row: Record<string, unknown> = {
      call_id: c.id,
      date: c.startedAt.toISOString(),
      customer_name: c.contact?.name ?? "",
      phone: c.contact?.phone ?? (c.direction === "INBOUND" ? c.fromNumber : c.toNumber) ?? "",
      agent: c.agent?.name ?? "",
      questionnaire: c.analysis?.questionnaire?.name ?? c.answers.find((a) => a.questionnaire)?.questionnaire?.name ?? "",
      lead_status: c.analysis?.leadStatus ?? "",
      lead_score: c.analysis?.leadScore ?? "",
      verification: verificationOf(c.answers.map((a) => a.status)),
      summary: c.analysis?.summary ?? c.summary ?? "",
      recording: c.recordingUrl ? `${site}/api/recordings/${c.id}` : "",
      call_link: `${site}/app/calls/${c.id}`,
    };
    for (const col of qcols) {
      const a = current.get(col.key.slice(2));
      row[col.key] = a ? displayValue(a.normalizedValue, a.originalText) : "";
    }
    return row;
  });
  return { columns: [...BASE_COLUMNS, ...qcols], rows };
}

export const QA_COLUMNS: ExportColumn[] = [
  { key: "call_id", label: "Call ID" },
  { key: "date", label: "Call date" },
  { key: "customer_name", label: "Customer name" },
  { key: "phone", label: "Phone" },
  { key: "agent", label: "Agent" },
  { key: "questionnaire", label: "Questionnaire" },
  { key: "question_key", label: "Question key" },
  { key: "question", label: "Question" },
  { key: "original_answer", label: "Customer's words" },
  { key: "normalized_value", label: "Normalised value" },
  { key: "confidence", label: "Confidence" },
  { key: "status", label: "Status" },
  { key: "source", label: "Source" },
  { key: "evidence", label: "Transcript evidence" },
  { key: "verified_at", label: "Verified at" },
  { key: "recording", label: "Recording" },
];

/** The complete question-and-answer report: one row per current answer. */
export async function qaRows(db: TenantDb, filters: ConversationFilters, opts: { limit?: number } = {}) {
  const calls = await loadCalls(db, filters, opts.limit ?? MAX_EXPORT_ROWS);
  const site = siteUrl();
  const rows: Record<string, unknown>[] = [];
  for (const c of calls) {
    for (const a of c.answers) {
      if (filters.verifiedOnly && a.status !== "verified") continue;
      rows.push({
        call_id: c.id,
        date: c.startedAt.toISOString(),
        customer_name: c.contact?.name ?? "",
        phone: c.contact?.phone ?? "",
        agent: c.agent?.name ?? "",
        questionnaire: a.questionnaire?.name ?? "",
        question_key: a.fieldKey,
        question: a.field?.label ?? a.fieldKey,
        original_answer: a.originalText,
        normalized_value: displayValue(a.normalizedValue, ""),
        confidence: Math.round(a.confidence * 100) / 100,
        status: a.status,
        source: a.source,
        evidence: a.evidence ?? "",
        verified_at: a.verifiedAt ? a.verifiedAt.toISOString() : "",
        recording: c.recordingUrl ? `${site}/api/recordings/${c.id}` : "",
      });
      if (rows.length >= MAX_EXPORT_ROWS) return { columns: QA_COLUMNS, rows };
    }
  }
  return { columns: QA_COLUMNS, rows };
}

/** How many calls match (for limits and previews). */
export const countRows = (db: TenantDb, filters: ConversationFilters) => db.call.count({ where: callWhere(filters) });
