import "server-only";
import type { TenantDb } from "../tenant";
import { CONDITION_OPERATORS, DEFAULT_SCORING, FIELD_TYPES, type ConditionOperator, type FieldDef, type FieldType, type FieldValidation, type QuestionnaireDef, type ScoringConfig } from "./types";

/** A questionnaire (with its live fields and conditions) as the engine uses it. Workspace-scoped through `db`. */
export async function loadQuestionnaire(db: TenantDb, id: string): Promise<QuestionnaireDef | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const q = await db.questionnaire.findFirst({
    where: { id, deletedAt: null },
    include: {
      fields: {
        where: { deletedAt: null },
        orderBy: { position: "asc" },
        include: { conditions: { include: { dependsOn: { select: { key: true, deletedAt: true } } } } },
      },
    },
  });
  if (!q) return null;
  const fields: FieldDef[] = q.fields.map((f) => ({
    id: f.id,
    key: f.key,
    label: f.label,
    prompt: f.prompt,
    type: (FIELD_TYPES as readonly string[]).includes(f.type) ? (f.type as FieldType) : "short_text",
    required: f.required,
    options: Array.isArray(f.options) ? (f.options as unknown[]).map(String).filter(Boolean) : [],
    validation: (f.validation && typeof f.validation === "object" ? f.validation : {}) as FieldValidation,
    position: f.position,
    conditions: f.conditions
      .filter((c) => !c.dependsOn.deletedAt && (CONDITION_OPERATORS as readonly string[]).includes(c.operator))
      .map((c) => ({ dependsOnKey: c.dependsOn.key, operator: c.operator as ConditionOperator, value: c.value })),
  }));
  return { id: q.id, name: q.name, fields, scoring: readScoring(q.scoring) };
}

export function readScoring(raw: unknown): ScoringConfig {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<ScoringConfig>;
  const rules = Array.isArray(s.rules)
    ? s.rules.filter((r) => r && typeof r.fieldKey === "string" && Number.isFinite(Number(r.points)) && (CONDITION_OPERATORS as readonly string[]).includes(r.operator))
        .map((r) => ({ fieldKey: r.fieldKey, operator: r.operator, value: r.value ?? null, points: Number(r.points), reason: String(r.reason ?? "") }))
    : [];
  const t = s.thresholds ?? DEFAULT_SCORING.thresholds;
  const hot = Number.isFinite(Number(t.hot)) ? Number(t.hot) : 70;
  const warm = Number.isFinite(Number(t.warm)) ? Number(t.warm) : 40;
  return { rules, thresholds: { hot, warm: Math.min(warm, hot) } };
}

/** The questionnaire assigned to an agent (or null). */
export async function questionnaireForAgent(db: TenantDb, agentId: number | null): Promise<QuestionnaireDef | null> {
  if (!agentId) return null;
  const a = await db.agent.findUnique({ where: { id: agentId }, select: { questionnaireId: true } });
  return a?.questionnaireId ? loadQuestionnaire(db, a.questionnaireId) : null;
}
