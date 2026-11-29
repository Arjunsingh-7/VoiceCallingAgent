/**
 * Explainable lead scoring (pure). Every point added or removed is recorded with its reason, so a manager
 * can see exactly why a lead is "hot". Rules:
 *
 * 1. Workspace rules (questionnaire.scoring.rules): when an answer matches `operator value`, add `points`
 *    (negative allowed). A rule of −50 or less is a knock-out: the lead is "disqualified".
 * 2. Built-in signals: appointment booked +30; interest high +25 / medium +10; each objection −5 (max −15);
 *    required questions answered: up to +20 (proportional).
 * 3. The score is clamped to 0–100. Status, in order:
 *    not interested → "not_interested" (score at most 10) · knock-out rule → "disqualified" ·
 *    score ≥ hot and every required question answered → "qualified" · score ≥ hot → "hot" ·
 *    callback requested → "callback_required" · score ≥ warm → "warm" · otherwise "cold".
 */
import { isFieldActive, matches } from "./conditions";
import { DEFAULT_SCORING, type LeadStatus, type QuestionnaireDef } from "./types";

export type LeadSignals = {
  interest: "high" | "medium" | "low" | "none";
  callbackRequested: boolean;
  notInterested: boolean;
  appointmentBooked: boolean;
  objections: string[];
};

export type LeadScore = { score: number; status: LeadStatus; reasons: { points: number; reason: string }[]; requiredAnswered: number; requiredTotal: number };

const answered = (v: unknown) => !(v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0));

export function scoreLead(def: QuestionnaireDef | null, answersByKey: Record<string, unknown>, signals: LeadSignals): LeadScore {
  const reasons: { points: number; reason: string }[] = [];
  const scoring = def?.scoring ?? DEFAULT_SCORING;
  let knockOut = false;

  for (const r of scoring.rules ?? []) {
    if (!r?.fieldKey || !Number.isFinite(r.points)) continue;
    if (matches(answersByKey[r.fieldKey], r.operator, r.value)) {
      reasons.push({ points: r.points, reason: r.reason || `${r.fieldKey} ${r.operator} ${r.value ?? ""}`.trim() });
      if (r.points <= -50) knockOut = true;
    }
  }

  // Required questions that apply to this caller (conditions met).
  const required = (def?.fields ?? []).filter((f) => f.required && isFieldActive(f, answersByKey));
  const requiredAnswered = required.filter((f) => answered(answersByKey[f.key])).length;
  if (required.length) {
    const pts = Math.round((requiredAnswered / required.length) * 20);
    reasons.push({ points: pts, reason: `${requiredAnswered} of ${required.length} required questions answered` });
  }
  if (signals.appointmentBooked) reasons.push({ points: 30, reason: "Appointment booked on the call" });
  if (signals.interest === "high") reasons.push({ points: 25, reason: "Caller showed strong interest" });
  else if (signals.interest === "medium") reasons.push({ points: 10, reason: "Caller showed some interest" });
  const objections = signals.objections.slice(0, 3);
  for (const o of objections) reasons.push({ points: -5, reason: `Objection: ${o}` });

  let score = Math.max(0, Math.min(100, reasons.reduce((n, r) => n + r.points, 0)));
  const { hot, warm } = scoring.thresholds ?? DEFAULT_SCORING.thresholds;
  let status: LeadStatus;
  if (signals.notInterested) {
    score = Math.min(score, 10);
    reasons.push({ points: 0, reason: "Caller said they are not interested" });
    status = "not_interested";
  } else if (knockOut) status = "disqualified";
  else if (score >= hot && requiredAnswered === required.length) status = "qualified";
  else if (score >= hot) status = "hot";
  else if (signals.callbackRequested) status = "callback_required";
  else if (score >= warm) status = "warm";
  else status = "cold";
  return { score, status, reasons, requiredAnswered, requiredTotal: required.length };
}
