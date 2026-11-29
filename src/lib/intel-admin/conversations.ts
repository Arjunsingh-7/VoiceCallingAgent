import "server-only";
import type { Prisma } from "@prisma/client";
import type { AnswerStatus, ConversationFilters, FieldType, LeadStatus } from "../intel/types";
import { ANSWER_STATUSES, LEAD_STATUSES } from "../intel/types";
import type { TenantDb } from "../tenant";
import { dayKey, startOfDay } from "../util";

/**
 * Read side of Conversation Intelligence, shared by the dashboard and the REST API: the conversation list
 * (with each call's current answers), one conversation in full, and the overview / analytics numbers.
 * "Current" answer = the newest, not-superseded row per question (corrections keep their history).
 */

export const LIVE_STATUSES = ["queued", "ringing", "in-progress", "forwarding"];

export type AnswerCell = { id: string; value: string; status: AnswerStatus; confidence: number; source: string };

export type ConversationRow = {
  callId: number;
  startedAt: Date;
  endedAt: Date | null;
  live: boolean;
  direction: string;
  durationSec: number | null;
  contact: { id: number; name: string | null; phone: string } | null;
  agent: { id: number; name: string } | null;
  questionnaire: { id: string; name: string } | null;
  leadStatus: LeadStatus | null;
  leadScore: number | null;
  analysisStatus: string | null;
  answers: Record<string, AnswerCell>;
  verification: "verified" | "partial" | "unverified" | "none";
};

/** Text of a normalized value for tables and exports. */
export function displayValue(v: unknown, fallback: string): string {
  if (v === null || v === undefined || v === "") return fallback;
  if (Array.isArray(v)) return v.map(String).join(", ");
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** First moment of a YYYY-MM-DD day in the workspace's time zone. */
export function dayStart(ymd: string, timezone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const noon = new Date(`${ymd}T12:00:00Z`);
  return Number.isNaN(noon.getTime()) ? null : startOfDay(timezone, noon);
}

export function callWhere(f: ConversationFilters, timezone: string): Prisma.CallWhereInput {
  const and: Prisma.CallWhereInput[] = [{ isTest: false }];
  const from = f.from ? dayStart(f.from, timezone) : null;
  const toStart = f.to ? dayStart(f.to, timezone) : null;
  if (from) and.push({ startedAt: { gte: from } });
  if (toStart) and.push({ startedAt: { lt: new Date(toStart.getTime() + 86_400_000) } });
  if (f.agentId) and.push({ agentId: f.agentId });
  if (f.callIds?.length) and.push({ id: { in: f.callIds.slice(0, 1000) } });
  if (f.leadStatus) and.push({ analysis: { is: { leadStatus: f.leadStatus } } });
  if (f.questionnaireId) and.push({ OR: [{ analysis: { is: { questionnaireId: f.questionnaireId } } }, { answers: { some: { questionnaireId: f.questionnaireId } } }] });
  if (f.verification) and.push({ answers: { some: { status: f.verification, supersededAt: null } } });
  if (f.verifiedOnly) and.push({ answers: { some: { status: "verified", supersededAt: null } } });
  const q = f.q?.trim().slice(0, 80);
  if (q) {
    const digits = q.replace(/\D/g, "");
    and.push({
      OR: [
        { contact: { is: { name: { contains: q, mode: "insensitive" } } } },
        ...(digits.length >= 3 ? [{ contact: { is: { phone: { contains: digits } } } }, { fromNumber: { contains: digits } }, { toNumber: { contains: digits } }] : []),
        ...(/^\d+$/.test(q) ? [{ id: Number(q) }] : []),
      ],
    });
  }
  return { AND: and };
}

/** Parse filters from URL search params (dashboard + API). Unknown values are ignored. */
export function filtersFrom(sp: URLSearchParams): ConversationFilters {
  const num = (k: string) => {
    const n = Number(sp.get(k));
    return Number.isSafeInteger(n) && n > 0 ? n : undefined;
  };
  const day = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(sp.get(k) ?? "") ? sp.get(k)! : undefined);
  const lead = sp.get("leadStatus");
  const ver = sp.get("verification");
  const qid = sp.get("questionnaireId");
  const ids = (sp.get("callIds") ?? "").split(",").map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
  return {
    q: sp.get("q")?.slice(0, 80) || undefined,
    from: day("from"),
    to: day("to"),
    agentId: num("agentId"),
    questionnaireId: qid && /^[0-9a-f-]{36}$/i.test(qid) ? qid : undefined,
    leadStatus: (LEAD_STATUSES as readonly string[]).includes(lead ?? "") ? (lead as LeadStatus) : undefined,
    verification: (ANSWER_STATUSES as readonly string[]).includes(ver ?? "") ? (ver as AnswerStatus) : undefined,
    callIds: ids.length ? ids : undefined,
    verifiedOnly: sp.get("verifiedOnly") === "1" || undefined,
  };
}

async function currentAnswersFor(db: TenantDb, callIds: number[]) {
  if (!callIds.length) return new Map<number, Record<string, AnswerCell>>();
  const rows = await db.extractedAnswer.findMany({
    where: { callId: { in: callIds }, supersededAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, callId: true, fieldKey: true, originalText: true, normalizedValue: true, status: true, confidence: true, source: true },
  });
  const out = new Map<number, Record<string, AnswerCell>>();
  for (const r of rows) {
    const m = out.get(r.callId) ?? {};
    if (!m[r.fieldKey]) m[r.fieldKey] = { id: r.id, value: displayValue(r.normalizedValue, r.originalText), status: r.status as AnswerStatus, confidence: r.confidence, source: r.source };
    out.set(r.callId, m);
  }
  return out;
}

function verificationOf(answers: Record<string, AnswerCell>): ConversationRow["verification"] {
  const list = Object.values(answers).filter((a) => a.status !== "failed" && a.status !== "pending");
  if (!list.length) return "none";
  const verified = list.filter((a) => a.status === "verified").length;
  return verified === list.length ? "verified" : verified ? "partial" : "unverified";
}

export async function listConversations(db: TenantDb, f: ConversationFilters, timezone: string, page: { skip: number; take: number }) {
  const where = callWhere(f, timezone);
  const [calls, total] = await Promise.all([
    db.call.findMany({
      where,
      orderBy: { startedAt: "desc" },
      skip: page.skip,
      take: page.take,
      select: {
        id: true, startedAt: true, endedAt: true, status: true, direction: true, durationSec: true,
        contact: { select: { id: true, name: true, phone: true } },
        agent: { select: { id: true, name: true, questionnaire: { select: { id: true, name: true } } } },
        analysis: { select: { leadStatus: true, leadScore: true, status: true, questionnaire: { select: { id: true, name: true } } } },
      },
    }),
    db.call.count({ where }),
  ]);
  const answers = await currentAnswersFor(db, calls.map((c) => c.id));
  const rows: ConversationRow[] = calls.map((c) => {
    const a = answers.get(c.id) ?? {};
    return {
      callId: c.id,
      startedAt: c.startedAt,
      endedAt: c.endedAt,
      live: !c.endedAt && LIVE_STATUSES.includes(c.status),
      direction: c.direction,
      durationSec: c.durationSec,
      contact: c.contact,
      agent: c.agent ? { id: c.agent.id, name: c.agent.name } : null,
      questionnaire: c.analysis?.questionnaire ?? c.agent?.questionnaire ?? null,
      leadStatus: (c.analysis?.leadStatus as LeadStatus | null) ?? null,
      leadScore: c.analysis?.leadScore ?? null,
      analysisStatus: c.analysis?.status ?? null,
      answers: a,
      verification: verificationOf(a),
    };
  });
  return { rows, total };
}

export type ConversationDetail = NonNullable<Awaited<ReturnType<typeof getConversation>>>;

export async function getConversation(db: TenantDb, callId: number, opts: { history?: boolean } = {}) {
  if (!Number.isSafeInteger(callId) || callId <= 0) return null;
  const call = await db.call.findUnique({
    where: { id: callId },
    select: {
      id: true, direction: true, status: true, startedAt: true, answeredAt: true, endedAt: true, durationSec: true, endedReason: true, outcome: true,
      summary: true, recordingUrl: true, isTest: true, fromNumber: true, toNumber: true, provider: true,
      contact: { select: { id: true, name: true, phone: true, email: true } },
      agent: { select: { id: true, name: true, agentName: true, questionnaireId: true } },
      analysis: true,
      messages: { orderBy: { seq: "asc" }, select: { seq: true, role: true, text: true, at: true } },
      events: { where: { type: { in: ["transcript", "answer", "status"] } }, orderBy: { at: "asc" }, take: 500, select: { id: true, type: true, payload: true, at: true } },
    },
  });
  if (!call) return null;
  const questionnaireId = call.analysis?.questionnaireId ?? call.agent?.questionnaireId ?? null;
  const [fields, answers] = await Promise.all([
    questionnaireId
      ? db.questionnaireField.findMany({
          where: { questionnaireId, OR: [{ deletedAt: null }, { answers: { some: { callId } } }] },
          orderBy: { position: "asc" },
          select: { id: true, key: true, label: true, prompt: true, type: true, required: true, deletedAt: true },
        })
      : Promise.resolve([]),
    db.extractedAnswer.findMany({
      where: { callId, ...(opts.history ? {} : { supersededAt: null }) },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, fieldKey: true, fieldId: true, originalText: true, normalizedValue: true, confidence: true, status: true, source: true,
        evidence: true, note: true, supersededAt: true, supersededById: true, verifiedById: true, verifiedAt: true, createdAt: true,
      },
    }),
  ]);
  const questionnaire = questionnaireId ? await db.questionnaire.findUnique({ where: { id: questionnaireId }, select: { id: true, name: true } }) : null;
  const live = !call.endedAt && LIVE_STATUSES.includes(call.status);
  const current = new Map<string, (typeof answers)[number]>();
  for (const a of answers) if (!a.supersededAt && !current.has(a.fieldKey)) current.set(a.fieldKey, a);
  const required = fields.filter((f) => f.required && !f.deletedAt);
  const answeredRequired = required.filter((f) => {
    const a = current.get(f.key);
    return a && (a.status === "extracted" || a.status === "verified");
  }).length;
  return {
    call: { ...call, recordingUrl: undefined, hasRecording: Boolean(call.recordingUrl), recordingPath: call.recordingUrl ? `/api/recordings/${call.id}` : null, messages: undefined, events: undefined, analysis: undefined },
    live,
    questionnaire,
    fields: fields.map((f) => ({ ...f, type: f.type as FieldType })),
    answers: [...current.values()].map((a) => ({ ...a, display: displayValue(a.normalizedValue, a.originalText) })),
    history: opts.history ? answers.filter((a) => a.supersededAt).map((a) => ({ ...a, display: displayValue(a.normalizedValue, a.originalText) })) : [],
    progress: { answered: answeredRequired, total: required.length },
    analysis: call.analysis,
    transcript: call.messages,
    liveEvents: call.events,
  };
}

/** KPIs + charts for the overview (and GET /conversation-intelligence/overview). */
export async function overview(db: TenantDb, timezone: string, days = 30, now = new Date()) {
  const since = new Date(startOfDay(timezone, now).getTime() - (days - 1) * 86_400_000);
  const [conversations, answersByStatus, leadByStatus, activeAutomations, requiredIncomplete, answersRecent, recent] = await Promise.all([
    db.call.count({ where: { isTest: false, startedAt: { gte: since }, OR: [{ analysis: { isNot: null } }, { answers: { some: {} } }] } }),
    db.extractedAnswer.groupBy({ by: ["status"], where: { supersededAt: null, createdAt: { gte: since } }, _count: true }),
    db.callAnalysis.groupBy({ by: ["leadStatus"], where: { createdAt: { gte: since } }, _count: true }),
    db.integration.count({ where: { active: true, deletedAt: null } }),
    db.extractedAnswer.count({ where: { supersededAt: null, createdAt: { gte: since }, status: { in: ["needs_clarification", "failed"] }, field: { is: { required: true } } } }),
    db.extractedAnswer.findMany({ where: { supersededAt: null, createdAt: { gte: since } }, select: { createdAt: true, status: true } }),
    listConversations(db, {}, timezone, { skip: 0, take: 8 }),
  ]);
  const by = Object.fromEntries(answersByStatus.map((r) => [r.status, r._count])) as Record<string, number>;
  const questionsAsked = Object.values(by).reduce((a, b) => a + b, 0);
  const extracted = (by.extracted ?? 0) + (by.verified ?? 0);
  const leads = Object.fromEntries(leadByStatus.filter((r) => r.leadStatus).map((r) => [r.leadStatus!, r._count])) as Record<string, number>;
  const daysList = Array.from({ length: days }, (_, i) => dayKey(new Date(since.getTime() + i * 86_400_000 + 12 * 3_600_000), timezone));
  const perDay = new Map(daysList.map((d) => [d, { extracted: 0, verified: 0, needs_clarification: 0, failed: 0 }]));
  for (const a of answersRecent) {
    const d = perDay.get(dayKey(a.createdAt, timezone));
    if (d && a.status in d) d[a.status as keyof typeof d]++;
  }
  return {
    days,
    kpis: {
      conversations,
      questionsAsked,
      answersExtracted: extracted,
      qualifiedLeads: (leads.hot ?? 0) + (leads.qualified ?? 0),
      incomplete: requiredIncomplete,
      verificationRate: extracted ? Math.round(((by.verified ?? 0) / extracted) * 100) : null,
      activeAutomations,
    },
    answersPerDay: daysList.map((d) => ({ day: d, ...perDay.get(d)! })),
    leadStatus: leads,
    recent: recent.rows,
  };
}

/** Deeper analytics: lead score distribution, per-agent and per-question completion. */
export async function analytics(db: TenantDb, timezone: string, days = 30, now = new Date()) {
  const since = new Date(startOfDay(timezone, now).getTime() - (days - 1) * 86_400_000);
  const [scores, byField, byAgent] = await Promise.all([
    db.callAnalysis.findMany({ where: { createdAt: { gte: since }, leadScore: { not: null } }, select: { leadScore: true } }),
    db.extractedAnswer.groupBy({ by: ["fieldKey", "status"], where: { supersededAt: null, createdAt: { gte: since } }, _count: true }),
    db.callAnalysis.findMany({ where: { createdAt: { gte: since } }, select: { leadStatus: true, leadScore: true, call: { select: { agent: { select: { id: true, name: true } } } } } }),
  ]);
  const buckets = [0, 20, 40, 60, 80].map((lo) => ({ range: `${lo}–${lo + 19 + (lo === 80 ? 1 : 0)}`, count: scores.filter((s) => s.leadScore! >= lo && s.leadScore! < lo + 20 + (lo === 80 ? 1 : 0)).length }));
  const fields = new Map<string, Record<string, number>>();
  for (const r of byField) fields.set(r.fieldKey, { ...(fields.get(r.fieldKey) ?? {}), [r.status]: r._count });
  const agents = new Map<number, { name: string; calls: number; qualified: number; scoreSum: number; scored: number }>();
  for (const a of byAgent) {
    const ag = a.call.agent;
    if (!ag) continue;
    const m = agents.get(ag.id) ?? { name: ag.name, calls: 0, qualified: 0, scoreSum: 0, scored: 0 };
    m.calls++;
    if (a.leadStatus === "hot" || a.leadStatus === "qualified") m.qualified++;
    if (a.leadScore !== null) {
      m.scoreSum += a.leadScore;
      m.scored++;
    }
    agents.set(ag.id, m);
  }
  return {
    days,
    scoreDistribution: buckets,
    questions: [...fields.entries()].map(([key, s]) => ({ key, ...s })),
    agents: [...agents.entries()].map(([id, m]) => ({ id, name: m.name, calls: m.calls, qualified: m.qualified, avgScore: m.scored ? Math.round(m.scoreSum / m.scored) : null })),
  };
}
