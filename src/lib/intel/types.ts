/**
 * Conversation Intelligence — shared types and constants (pure; safe in browser components).
 * Used by the extraction engine (src/lib/intel/*), the REST API (src/app/api/v1/*), the dashboard
 * (src/app/app/intelligence/*) and the exports / automation code.
 */

export const FIELD_TYPES = [
  "short_text", "long_text", "number", "yes_no", "multiple_choice", "single_choice", "date", "phone", "email", "location", "custom",
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  short_text: "Short text",
  long_text: "Long text",
  number: "Number",
  yes_no: "Yes / No",
  multiple_choice: "Multiple choice",
  single_choice: "Single choice",
  date: "Date",
  phone: "Phone number",
  email: "Email",
  location: "Location",
  custom: "Custom field",
};

export const ANSWER_STATUSES = ["pending", "extracted", "verified", "needs_clarification", "failed"] as const;
export type AnswerStatus = (typeof ANSWER_STATUSES)[number];

export const ANSWER_STATUS_LABEL: Record<AnswerStatus, string> = {
  pending: "Pending",
  extracted: "Extracted",
  verified: "Verified",
  needs_clarification: "Needs clarification",
  failed: "Failed",
};

export const LEAD_STATUSES = ["hot", "warm", "cold", "not_interested", "callback_required", "qualified", "disqualified"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  hot: "Hot lead",
  warm: "Warm lead",
  cold: "Cold lead",
  not_interested: "Not interested",
  callback_required: "Callback required",
  qualified: "Qualified",
  disqualified: "Disqualified",
};

export const CONDITION_OPERATORS = ["equals", "not_equals", "contains", "gt", "lt", "answered"] as const;
export type ConditionOperator = (typeof CONDITION_OPERATORS)[number];

export type FieldValidation = { min?: number; max?: number; minLength?: number; maxLength?: number; pattern?: string; futureOnly?: boolean };

/** A question as the engine sees it. */
export type FieldDef = {
  id: string;
  key: string;
  label: string;
  prompt: string;
  type: FieldType;
  required: boolean;
  options: string[];
  validation: FieldValidation;
  position: number;
  conditions: { dependsOnKey: string; operator: ConditionOperator; value: string | null }[];
};

export type QuestionnaireDef = { id: string; name: string; fields: FieldDef[]; scoring: ScoringConfig };

/** Lead scoring: explainable rules + thresholds. */
export type ScoringRule = {
  fieldKey: string;
  operator: ConditionOperator;
  value: string | null;
  points: number;
  reason: string;
};
export type ScoringConfig = { rules: ScoringRule[]; thresholds: { hot: number; warm: number } };
export const DEFAULT_SCORING: ScoringConfig = { rules: [], thresholds: { hot: 70, warm: 40 } };

/** Automation events (n8n / webhooks / Google Sheets). */
export const AUTOMATION_EVENTS = [
  "call.started",
  "call.completed",
  "call.failed",
  "answer.extracted",
  "answer.verified",
  "conversation.answer.extracted",
  "conversation.verified",
  "lead.qualified",
  "lead.followup_required",
  "appointment.booked",
  "consultation.requested",
  "export.requested",
] as const;
export type AutomationEvent = (typeof AUTOMATION_EVENTS)[number];

/** Filters shared by the data table, exports and the REST API. */
export type ConversationFilters = {
  q?: string;
  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD
  agentId?: number;
  questionnaireId?: string;
  leadStatus?: LeadStatus;
  verification?: AnswerStatus;
  callIds?: number[];
  verifiedOnly?: boolean;
};
