import "server-only";
import { randomUUID } from "node:crypto";
import type { ExtractedAnswer, Prisma } from "@prisma/client";
import { audit } from "../audit";
import { kickAutomation } from "../automation/deliver";
import { emitEvent } from "../automation/events";
import type { TenantDb } from "../tenant";
import { conversationPayload } from "./payload";
import type { AnswerStatus, FieldDef, QuestionnaireDef } from "./types";
import { ANSWER_STATUSES } from "./types";
import { validateAnswer, type ValidateOptions } from "./validate";

/**
 * Extracted answers. History is never lost: a new version of an answer is a new row, and the old row gets
 * supersededAt / supersededById. "Current" answers are the rows that are not superseded.
 */

type OrgRef = { id: number; db: TenantDb };
const json = (v: unknown) => (v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue));

/** Current answers of a call: not superseded, newest per field. */
export async function currentAnswers(db: TenantDb, callId: number): Promise<ExtractedAnswer[]> {
  const rows = await db.extractedAnswer.findMany({ where: { callId, supersededAt: null }, orderBy: { createdAt: "desc" } });
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.fieldKey) ? false : (seen.add(r.fieldKey), true)));
}

/** Write a new version of an answer and retire the previous current one(s) for that field (one transaction). */
export async function writeVersion(
  db: TenantDb,
  data: {
    callId: number; contactId: number | null; questionnaireId: string | null; fieldId: string | null; fieldKey: string; originalText: string;
    normalizedValue: unknown; confidence: number; status: AnswerStatus; source: "live" | "post_call" | "manual"; evidence?: string | null;
    note?: string | null; verifiedById?: number | null;
  },
): Promise<ExtractedAnswer> {
  const id = randomUUID();
  const now = new Date();
  const [, created] = await db.$transaction([
    db.extractedAnswer.updateMany({ where: { callId: data.callId, fieldKey: data.fieldKey, supersededAt: null }, data: { supersededAt: now, supersededById: id } }),
    db.extractedAnswer.create({
      data: {
        id,
        callId: data.callId,
        contactId: data.contactId,
        questionnaireId: data.questionnaireId,
        fieldId: data.fieldId,
        fieldKey: data.fieldKey.slice(0, 40),
        originalText: data.originalText.slice(0, 4000),
        normalizedValue: json(data.normalizedValue ?? null),
        confidence: Math.max(0, Math.min(1, Number.isFinite(data.confidence) ? data.confidence : 0)),
        status: data.status,
        source: data.source,
        evidence: data.evidence?.slice(0, 4000) ?? null,
        note: data.note?.slice(0, 300) ?? null,
        verifiedById: data.verifiedById ?? null,
        verifiedAt: data.status === "verified" ? now : null,
      } as never,
    }),
  ]);
  return created as ExtractedAnswer;
}

export type RecordAnswerArgs = { field_key: string; answer: string; value?: string; confidence?: number; needs_clarification?: boolean };

/**
 * The record_answer tool, during a call. Validates the value for the question's type and stores it as
 * "extracted" (or "needs_clarification"). Returns what the agent should do next.
 */
export async function recordLiveAnswer(
  org: OrgRef,
  call: { id: number; contactId: number | null; isTest: boolean },
  def: QuestionnaireDef | null,
  args: RecordAnswerArgs,
  opts: ValidateOptions,
): Promise<{ saved: boolean; status?: AnswerStatus; message: string; answerId?: string }> {
  const field: FieldDef | undefined = def?.fields.find((f) => f.key === args.field_key);
  if (!def) return { saved: false, message: "This agent has no questionnaire; nothing to record." };
  if (!field) return { saved: false, message: `Unknown field_key "${args.field_key}". Use one of: ${def.fields.map((f) => f.key).join(", ")}.` };
  const answer = (args.answer ?? "").trim();
  if (!answer) return { saved: false, message: "No answer text. Only record what the caller actually said." };

  let status: AnswerStatus = "extracted";
  let value: unknown = null;
  let note: string | null = null;
  // The agent's normalized value first, then the caller's own words.
  const tries = [args.value, answer].filter((x): x is string => typeof x === "string" && x.trim().length > 0);
  let reason = "";
  for (const t of tries) {
    const r = validateAnswer(field, t, opts);
    if (r.ok) {
      value = r.value;
      reason = "";
      break;
    }
    reason = r.reason;
  }
  if (reason || args.needs_clarification) {
    status = "needs_clarification";
    note = args.needs_clarification ? "The agent could not get a clear answer." : reason;
  }
  const row = await writeVersion(org.db, {
    callId: call.id, contactId: call.contactId, questionnaireId: def.id, fieldId: field.id, fieldKey: field.key, originalText: answer,
    normalizedValue: status === "extracted" ? value : null, confidence: Number(args.confidence ?? (status === "extracted" ? 0.8 : 0.3)),
    status, source: "live", evidence: answer, note,
  });
  await org.db.callEvent.create({
    data: { callId: call.id, type: "answer", payload: json({ fieldKey: field.key, label: field.label, answer, value, status, note, isTest: call.isTest }) } as never,
  });
  if (status === "extracted") {
    await emitEvent(org, "conversation.answer.extracted", {
      callId: call.id, isTest: call.isTest, field: { key: field.key, label: field.label, type: field.type }, answer: { original: answer, value, confidence: row.confidence, status },
    }, `${call.id}:${field.key}:${row.id}`);
    kickAutomation();
    return { saved: true, status, answerId: row.id, message: "Saved. Continue with the next question." };
  }
  return { saved: false, status, answerId: row.id, message: args.needs_clarification ? "Noted as unclear. Move on to the next question." : `Not valid: ${reason} Ask the caller again once, in simpler words.` };
}

/** Staff correct or confirm one answer. A new version is written; the old one stays in history. */
export async function editAnswer(org: OrgRef, answerId: string, userId: number, input: { value?: string; status?: AnswerStatus; note?: string }): Promise<ExtractedAnswer> {
  if (!/^[0-9a-f-]{36}$/i.test(answerId)) throw new Error("Answer not found.");
  const old = await org.db.extractedAnswer.findUnique({ where: { id: answerId }, include: { field: true } });
  if (!old || old.supersededAt) throw new Error("Answer not found (or already replaced by a newer version).");
  if (input.status && !(ANSWER_STATUSES as readonly string[]).includes(input.status)) throw new Error("Invalid status.");
  let normalized: unknown = old.normalizedValue;
  let original = old.originalText;
  if (input.value !== undefined) {
    const v = input.value.trim();
    original = v;
    normalized = v;
    if (old.field && !old.field.deletedAt) {
      const settings = await org.db.settings.findFirst({ select: { timezone: true, defaultCountry: true } });
      const def: FieldDef = {
        id: old.field.id, key: old.field.key, label: old.field.label, prompt: old.field.prompt, type: old.field.type as FieldDef["type"],
        required: old.field.required, options: Array.isArray(old.field.options) ? (old.field.options as unknown[]).map(String) : [],
        validation: (old.field.validation ?? {}) as FieldDef["validation"], position: old.field.position, conditions: [],
      };
      const r = validateAnswer(def, v, { timezone: settings?.timezone, defaultCountry: settings?.defaultCountry });
      if (!r.ok) throw new Error(r.reason);
      normalized = r.value;
    }
  }
  const status = input.status ?? "verified";
  const row = await writeVersion(org.db, {
    callId: old.callId, contactId: old.contactId, questionnaireId: old.questionnaireId, fieldId: old.fieldId, fieldKey: old.fieldKey,
    originalText: original, normalizedValue: normalized, confidence: status === "verified" ? 1 : old.confidence, status, source: "manual",
    evidence: old.evidence, note: input.note ?? (input.value !== undefined ? "Corrected by staff" : "Checked by staff"), verifiedById: status === "verified" ? userId : null,
  });
  await audit(org.id, userId, "answer.edit", "ExtractedAnswer", row.id, { previous: old.id, fieldKey: old.fieldKey, status });
  if (status === "verified") {
    await emitEvent(org, "conversation.verified", { callId: old.callId, by: "staff", fieldKey: old.fieldKey, conversation: await conversationPayload(org.db, old.callId) }, `${old.callId}:manual:${row.id}`);
    kickAutomation();
  }
  return row;
}

/** Staff confirm every extracted answer of a call at once. */
export async function verifyConversation(org: OrgRef, callId: number, userId: number): Promise<{ verified: number }> {
  const call = await org.db.call.findUnique({ where: { id: callId }, select: { id: true } });
  if (!call) throw new Error("Conversation not found.");
  const current = (await currentAnswers(org.db, callId)).filter((a) => a.status === "extracted");
  for (const a of current) {
    await writeVersion(org.db, {
      callId, contactId: a.contactId, questionnaireId: a.questionnaireId, fieldId: a.fieldId, fieldKey: a.fieldKey, originalText: a.originalText,
      normalizedValue: a.normalizedValue, confidence: 1, status: "verified", source: "manual", evidence: a.evidence, note: "Checked by staff", verifiedById: userId,
    });
  }
  await audit(org.id, userId, "conversation.verify", "Call", callId, { verified: current.length });
  if (current.length) {
    await emitEvent(org, "conversation.verified", { callId, by: "staff", verified: current.length, conversation: await conversationPayload(org.db, callId) }, `${callId}:manual-all:${Date.now()}`);
    kickAutomation();
  }
  return { verified: current.length };
}
