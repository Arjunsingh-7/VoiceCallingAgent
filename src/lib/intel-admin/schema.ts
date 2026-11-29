import { z } from "zod";
import { CONDITION_OPERATORS, FIELD_TYPES, type FieldType } from "../intel/types";

/**
 * Validation for questionnaires, questions, conditions and scoring. Pure (unit-tested); used by the REST API
 * and the Question Builder's server actions.
 */

export const FIELD_KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;
export const CHOICE_TYPES: FieldType[] = ["single_choice", "multiple_choice"];

/** "Budget (₹)" → "budget" — a key suggestion from a label. */
export function keyFromLabel(label: string): string {
  const k = label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "q_$1").slice(0, 40);
  return k || "question";
}

export const ValidationSchema = z
  .object({
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
    minLength: z.number().int().min(0).max(5000).optional(),
    maxLength: z.number().int().min(1).max(5000).optional(),
    pattern: z
      .string()
      .max(200)
      .refine((p) => {
        try {
          new RegExp(p);
          return true;
        } catch {
          return false;
        }
      }, "Pattern is not a valid regular expression")
      .optional(),
    futureOnly: z.boolean().optional(),
  })
  .strict()
  .refine((v) => v.min === undefined || v.max === undefined || v.min <= v.max, "Minimum must not be above maximum")
  .refine((v) => v.minLength === undefined || v.maxLength === undefined || v.minLength <= v.maxLength, "Minimum length must not be above maximum length");

export const ConditionInput = z.object({
  dependsOnKey: z.string().regex(FIELD_KEY_RE, "Condition must point to a question key"),
  operator: z.enum(CONDITION_OPERATORS),
  value: z.string().trim().max(200).nullable().optional(),
});

export const FieldInput = z
  .object({
    id: z.string().uuid().optional(),
    key: z.string().trim().regex(FIELD_KEY_RE, "Key: lowercase letters, numbers and _ (start with a letter, max 40)"),
    label: z.string().trim().min(1, "Give the question a label").max(120),
    prompt: z.string().trim().min(3, "Write what the agent asks").max(1000),
    type: z.enum(FIELD_TYPES),
    required: z.boolean().default(false),
    options: z.array(z.string().trim().min(1).max(100)).max(50).default([]),
    validation: ValidationSchema.default({}),
    conditions: z.array(ConditionInput).max(5).default([]),
  })
  .superRefine((f, ctx) => {
    if (CHOICE_TYPES.includes(f.type) && f.options.length < 2) ctx.addIssue({ code: "custom", path: ["options"], message: "Choice questions need at least 2 options" });
    if (new Set(f.options.map((o) => o.toLowerCase())).size !== f.options.length) ctx.addIssue({ code: "custom", path: ["options"], message: "Options must be unique" });
    for (const c of f.conditions) {
      if (c.dependsOnKey === f.key) ctx.addIssue({ code: "custom", path: ["conditions"], message: "A question cannot depend on itself" });
      if (c.operator !== "answered" && !c.value) ctx.addIssue({ code: "custom", path: ["conditions"], message: "Give the condition a value" });
    }
  });
export type FieldInputT = z.infer<typeof FieldInput>;

export const ScoringInput = z.object({
  rules: z
    .array(
      z.object({
        fieldKey: z.string().regex(FIELD_KEY_RE),
        operator: z.enum(CONDITION_OPERATORS),
        value: z.string().trim().max(200).nullable().default(null),
        points: z.number().int().min(-100).max(100),
        reason: z.string().trim().min(1, "Explain the rule (shown with the score)").max(200),
      }),
    )
    .max(50)
    .default([]),
  thresholds: z
    .object({ hot: z.number().int().min(0).max(1000), warm: z.number().int().min(0).max(1000) })
    .refine((t) => t.warm <= t.hot, "Warm threshold must be at or below the hot threshold")
    .default({ hot: 70, warm: 40 }),
});
export type ScoringInputT = z.infer<typeof ScoringInput>;

export const QuestionnaireInput = z.object({
  name: z.string().trim().min(1, "Name the questionnaire").max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  active: z.boolean().default(true),
  isTemplate: z.boolean().default(false),
  fields: z.array(FieldInput).max(60).default([]),
  scoring: ScoringInput.optional(),
});
export type QuestionnaireInputT = z.infer<typeof QuestionnaireInput>;

export const QuestionnairePatch = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  active: z.boolean().optional(),
  isTemplate: z.boolean().optional(),
  fields: z.array(FieldInput).max(60).optional(),
  scoring: ScoringInput.optional(),
  agentIds: z.array(z.number().int().positive()).max(100).optional(),
});

/**
 * Whole-questionnaire checks: keys unique, every condition points to an EARLIER question (so the order the
 * agent asks in is always valid and there can be no cycle), scoring rules reference existing keys.
 */
export function checkQuestionnaire(fields: { key: string; conditions: { dependsOnKey: string }[] }[], scoring?: { rules: { fieldKey: string }[] }): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const f of fields) {
    if (seen.has(f.key)) problems.push(`Two questions use the key "${f.key}".`);
    for (const c of f.conditions) {
      if (!seen.has(c.dependsOnKey)) problems.push(`"${f.key}" depends on "${c.dependsOnKey}", which must be an earlier question.`);
    }
    seen.add(f.key);
  }
  for (const r of scoring?.rules ?? []) if (!seen.has(r.fieldKey)) problems.push(`A scoring rule uses "${r.fieldKey}", which is not a question.`);
  return problems;
}

/** Defensive cycle check for stored conditions (graph of key → keys it depends on). */
export function hasCycle(edges: Record<string, string[]>): boolean {
  const state: Record<string, 0 | 1 | 2> = {};
  const visit = (n: string): boolean => {
    if (state[n] === 1) return true;
    if (state[n] === 2) return false;
    state[n] = 1;
    for (const m of edges[n] ?? []) if (visit(m)) return true;
    state[n] = 2;
    return false;
  };
  return Object.keys(edges).some((n) => visit(n));
}

/** Move one item up or down in a list of ids (keyboard-friendly reordering). */
export function moveItem<T>(list: T[], index: number, dir: -1 | 1): T[] {
  const j = index + dir;
  if (index < 0 || index >= list.length || j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[index], out[j]] = [out[j], out[index]];
  return out;
}
