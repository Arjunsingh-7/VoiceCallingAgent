import "server-only";
import type { TenantDb } from "../tenant";
import { displayValue } from "./validate";

/**
 * The conversation as automation events carry it (n8n, webhooks, Google Sheets). Stable shape:
 * {
 *   call: { id, direction, status, startedAt, endedAt, durationSec, fromNumber, toNumber, outcome, isTest, recordingPath, portalPath },
 *   contact: { id, name, phone, email, city } | null,
 *   agent: { id, name } | null,
 *   questionnaire: { id, name } | null,
 *   answers: { [fieldKey]: { value, display, original, status, confidence } },
 *   analysis: { leadStatus, leadScore, scoreReasons, summary, intent, interestLevel, objections, followUpRequired, appointmentRequired, nextAction } | null
 * }
 */
export async function conversationPayload(db: TenantDb, callId: number) {
  const call = await db.call.findUnique({
    where: { id: callId },
    include: {
      contact: { select: { id: true, name: true, phone: true, email: true, city: true } },
      agent: { select: { id: true, name: true } },
      analysis: { include: { questionnaire: { select: { id: true, name: true } } } },
      answers: { where: { supersededAt: null }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!call) return null;
  const answers: Record<string, { value: unknown; display: string; original: string; status: string; confidence: number }> = {};
  for (const a of call.answers) {
    if (answers[a.fieldKey]) continue; // newest first
    answers[a.fieldKey] = { value: a.normalizedValue ?? null, display: displayValue(a.normalizedValue), original: a.originalText, status: a.status, confidence: a.confidence };
  }
  const an = call.analysis;
  return {
    call: {
      id: call.id,
      direction: call.direction,
      status: call.status,
      startedAt: call.startedAt.toISOString(),
      endedAt: call.endedAt?.toISOString() ?? null,
      durationSec: call.durationSec,
      fromNumber: call.fromNumber,
      toNumber: call.toNumber,
      outcome: call.outcome,
      isTest: call.isTest,
      recordingPath: call.recordingUrl ? `/api/recordings/${call.id}` : null,
      portalPath: `/app/calls/${call.id}`,
    },
    contact: call.contact,
    agent: call.agent,
    questionnaire: an?.questionnaire ?? null,
    answers,
    analysis: an
      ? {
          leadStatus: an.leadStatus, leadScore: an.leadScore, scoreReasons: an.scoreReasons, summary: an.summary, intent: an.intent,
          interestLevel: an.interestLevel, objections: an.objections, followUpRequired: an.followUpRequired,
          appointmentRequired: an.appointmentRequired, nextAction: an.nextAction,
        }
      : null,
  };
}
