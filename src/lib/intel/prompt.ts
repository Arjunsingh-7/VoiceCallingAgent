/**
 * The questionnaire as instructions for the voice agent (pure). Added to the agent's system prompt when the
 * agent has a questionnaire; it replaces the industry's "details to collect" list.
 */
import { describeCondition } from "./conditions";
import { FIELD_TYPE_LABEL, type FieldDef, type QuestionnaireDef } from "./types";

function typeHint(f: FieldDef): string {
  switch (f.type) {
    case "number":
      return "a number (value: digits only, e.g. 2500000 for 25 lakh)";
    case "yes_no":
      return "yes or no (value: yes / no)";
    case "single_choice":
      return `one of: ${f.options.join(" | ")} (value: exactly one option)`;
    case "multiple_choice":
      return `one or more of: ${f.options.join(" | ")} (value: options separated by commas)`;
    case "date":
      return "a date (value: YYYY-MM-DD)";
    case "phone":
      return "a phone number (value: digits with country code)";
    case "email":
      return "an email address (value: the email, spelled out)";
    case "location":
      return "an area / city";
    default:
      return FIELD_TYPE_LABEL[f.type].toLowerCase();
  }
}

export function questionnairePrompt(def: QuestionnaireDef): string {
  const fields = [...def.fields].sort((a, b) => a.position - b.position);
  const labelOf = (key: string) => fields.find((f) => f.key === key)?.label ?? key;
  const lines = fields.map((f, i) => {
    const cond = f.conditions.length ? ` — ask ${f.conditions.map((c) => describeCondition(c, labelOf)).join(" and ")}` : "";
    return `${i + 1}. [${f.key}] ${f.prompt.trim() || f.label}${f.required ? " (required)" : " (optional)"} — answer: ${typeHint(f)}${cond}`;
  });
  return `[Questions to ask on this call — "${def.name}"]
${lines.join("\n")}

How to collect the answers:
- Ask the questions in this order, one at a time, naturally and in the caller's language (English, Hindi or Hinglish). Do not read the keys aloud.
- Skip a question whose condition is not met, and any question the caller already answered.
- After each answer, call \`record_answer\` with field_key (the key in brackets), answer (the caller's exact words), value (the normalized value as described) and confidence (0 to 1).
- Never invent, assume or guess an answer. If the caller did not answer, do not call \`record_answer\` for that question.
- If the answer is unclear or \`record_answer\` says it is invalid, ask again once in simpler words. If it is still unclear, call \`record_answer\` with needs_clarification: true and move on.
- Required questions matter most; if the caller wants to stop, thank them and end politely.`;
}

/**
 * Vapi end-of-call analysis for the questionnaire (assistant.analysisPlan.structuredDataPlan → the report's
 * analysis.structuredData). Its values are only kept when the customer's transcript backs them up.
 */
export function analysisPlanFor(def: QuestionnaireDef): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  for (const f of def.fields) {
    const description = `${f.label}: ${f.prompt}`.slice(0, 300);
    if (f.type === "number") properties[f.key] = { type: "number", description };
    else if (f.type === "yes_no") properties[f.key] = { type: "boolean", description };
    else if (f.type === "single_choice" && f.options.length) properties[f.key] = { type: "string", enum: f.options, description };
    else if (f.type === "multiple_choice" && f.options.length) properties[f.key] = { type: "array", items: { type: "string", enum: f.options }, description };
    else properties[f.key] = { type: "string", description };
  }
  return {
    structuredDataPlan: {
      enabled: true,
      schema: { type: "object", properties },
      timeoutSeconds: 15,
    },
  };
}
