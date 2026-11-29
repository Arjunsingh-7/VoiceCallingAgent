import "server-only";
import type { Prisma } from "@prisma/client";
import { audit } from "../audit";
import type { ConditionOperator, FieldType, FieldValidation, ScoringConfig } from "../intel/types";
import { DEFAULT_SCORING } from "../intel/types";
import type { TenantDb } from "../tenant";
import { ApiError, notFound } from "../api/errors";
import {
  FieldInput, QuestionnaireInput, QuestionnairePatch, ScoringInput, checkQuestionnaire, hasCycle,
  type FieldInputT, type QuestionnaireInputT, type ScoringInputT,
} from "./schema";

/**
 * Questionnaire management (Question Builder + REST API). Every write goes through the workspace's own
 * client (tenant isolation), runs in one transaction when it touches several rows, and is audited.
 * Deleting is soft: questionnaires get deletedAt; a deleted question keeps its history (answers point to
 * it) and gets a renamed key so the key can be reused.
 */

type Org = { id: number; db: TenantDb };

export type FieldView = {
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

export type QuestionnaireView = {
  id: string;
  name: string;
  description: string | null;
  isTemplate: boolean;
  active: boolean;
  scoring: ScoringConfig;
  createdAt: Date;
  updatedAt: Date;
  fields: FieldView[];
  agents: { id: number; name: string }[];
};

const asStrings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const asScoring = (v: unknown): ScoringConfig => {
  const p = ScoringInput.safeParse(v ?? {});
  return p.success ? (p.data as ScoringConfig) : DEFAULT_SCORING;
};

export async function listQuestionnaires(db: TenantDb, opts: { templates?: boolean; skip?: number; take?: number } = {}) {
  const where = { deletedAt: null, ...(opts.templates === undefined ? {} : { isTemplate: opts.templates }) };
  const [rows, total] = await Promise.all([
    db.questionnaire.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: opts.skip,
      take: opts.take,
      select: {
        id: true, name: true, description: true, isTemplate: true, active: true, createdAt: true, updatedAt: true,
        _count: { select: { fields: { where: { deletedAt: null } }, agents: true, answers: true } },
        agents: { select: { id: true, name: true } },
      },
    }),
    db.questionnaire.count({ where }),
  ]);
  return {
    total,
    rows: rows.map((r) => ({ id: r.id, name: r.name, description: r.description, isTemplate: r.isTemplate, active: r.active, createdAt: r.createdAt, updatedAt: r.updatedAt, questions: r._count.fields, answers: r._count.answers, agents: r.agents })),
  };
}

export async function getQuestionnaire(db: TenantDb, id: string): Promise<QuestionnaireView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const q = await db.questionnaire.findFirst({
    where: { id, deletedAt: null },
    include: {
      fields: {
        where: { deletedAt: null },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        include: { conditions: { include: { dependsOn: { select: { key: true } } } } },
      },
      agents: { select: { id: true, name: true } },
    },
  });
  if (!q) return null;
  return {
    id: q.id, name: q.name, description: q.description, isTemplate: q.isTemplate, active: q.active, createdAt: q.createdAt, updatedAt: q.updatedAt,
    scoring: asScoring(q.scoring),
    agents: q.agents,
    fields: q.fields.map((f) => ({
      id: f.id, key: f.key, label: f.label, prompt: f.prompt, type: f.type as FieldType, required: f.required,
      options: asStrings(f.options), validation: (f.validation ?? {}) as FieldValidation, position: f.position,
      conditions: f.conditions.map((c) => ({ dependsOnKey: c.dependsOn.key, operator: c.operator as ConditionOperator, value: c.value })),
    })),
  };
}

async function mustGet(db: TenantDb, id: string) {
  const q = await getQuestionnaire(db, id);
  if (!q) throw notFound("Questionnaire");
  return q;
}

function assertValid(fields: FieldInputT[], scoring?: ScoringInputT) {
  const problems = checkQuestionnaire(fields, scoring);
  const edges = Object.fromEntries(fields.map((f) => [f.key, f.conditions.map((c) => c.dependsOnKey)]));
  if (hasCycle(edges)) problems.push("Conditions form a loop.");
  if (problems.length) throw new ApiError(422, "validation_failed", problems[0], problems.map((message) => ({ path: "fields", message })));
}

/** The client inside db.$transaction(async (tx) => …) — still limited to the workspace. */
type Tx = Omit<TenantDb, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends" | "$use">;

/** Write the full list of questions (create / update by key, soft-delete the rest) and rebuild conditions. */
async function writeFields(tx: Tx, orgId: number, questionnaireId: string, fields: FieldInputT[]) {
  const existing = await tx.questionnaireField.findMany({ where: { organizationId: orgId, questionnaireId, deletedAt: null } });
  const byKey = new Map(existing.map((f) => [f.key, f]));
  const ids = new Map<string, string>();
  for (const [position, f] of fields.entries()) {
    const data = {
      label: f.label, prompt: f.prompt, type: f.type, required: f.required, position,
      options: f.options.length ? f.options : undefined,
      validation: Object.keys(f.validation).length ? (f.validation as Prisma.InputJsonValue) : undefined,
    };
    const prev = byKey.get(f.key);
    if (prev) {
      await tx.questionnaireField.update({ where: { id: prev.id }, data: { ...data, options: f.options.length ? f.options : [], validation: f.validation as Prisma.InputJsonValue } });
      ids.set(f.key, prev.id);
      byKey.delete(f.key);
    } else {
      const row = await tx.questionnaireField.create({ data: { ...data, organizationId: orgId, questionnaireId, key: f.key } });
      ids.set(f.key, row.id);
    }
  }
  // Questions no longer in the list: soft-delete (answers keep pointing to them) and free the key.
  for (const gone of byKey.values()) await softDeleteField(tx, gone.id, gone.key);
  // Conditions are rebuilt from the list.
  await tx.questionCondition.deleteMany({ where: { organizationId: orgId, field: { questionnaireId } } });
  for (const f of fields) {
    for (const c of f.conditions) {
      await tx.questionCondition.create({ data: { organizationId: orgId, fieldId: ids.get(f.key)!, dependsOnFieldId: ids.get(c.dependsOnKey)!, operator: c.operator, value: c.value ?? null } });
    }
  }
}

async function softDeleteField(tx: Tx, id: string, key: string) {
  const freed = `x${Date.now().toString(36)}_${key}`.slice(0, 40);
  await tx.questionCondition.deleteMany({ where: { OR: [{ fieldId: id }, { dependsOnFieldId: id }] } });
  await tx.questionnaireField.update({ where: { id }, data: { deletedAt: new Date(), key: freed } });
}

async function setAgents(tx: Tx, orgId: number, questionnaireId: string, agentIds: number[]) {
  if (agentIds.length) {
    const found = await tx.agent.count({ where: { organizationId: orgId, id: { in: agentIds } } });
    if (found !== new Set(agentIds).size) throw new ApiError(422, "validation_failed", "One of the agents does not exist in this workspace.");
  }
  await tx.agent.updateMany({ where: { organizationId: orgId, questionnaireId, id: { notIn: agentIds } }, data: { questionnaireId: null } });
  if (agentIds.length) await tx.agent.updateMany({ where: { organizationId: orgId, id: { in: agentIds } }, data: { questionnaireId } });
}

export async function createQuestionnaire(org: Org, userId: number | null, raw: unknown): Promise<QuestionnaireView> {
  const input: QuestionnaireInputT = QuestionnaireInput.parse(raw);
  assertValid(input.fields, input.scoring);
  const id = await org.db.$transaction(async (tx) => {
    const q = await tx.questionnaire.create({
      data: { organizationId: org.id, name: input.name, description: input.description ?? null, active: input.active, isTemplate: input.isTemplate, scoring: (input.scoring ?? DEFAULT_SCORING) as Prisma.InputJsonValue },
    });
    await writeFields(tx, org.id, q.id, input.fields);
    return q.id;
  });
  await audit(org.id, userId, "questionnaire.create", "Questionnaire", id, { name: input.name, questions: input.fields.length });
  return mustGet(org.db, id);
}

export async function updateQuestionnaire(org: Org, userId: number | null, id: string, raw: unknown): Promise<QuestionnaireView> {
  const patch = QuestionnairePatch.parse(raw);
  const current = await mustGet(org.db, id);
  const fields = patch.fields ?? current.fields.map((f) => FieldInput.parse(fieldInputOf(f)));
  const scoring = patch.scoring ?? (current.scoring as ScoringInputT);
  assertValid(fields, scoring);
  await org.db.$transaction(async (tx) => {
    await tx.questionnaire.update({
      where: { id },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
        ...(patch.isTemplate !== undefined ? { isTemplate: patch.isTemplate } : {}),
        ...(patch.scoring ? { scoring: patch.scoring as Prisma.InputJsonValue } : {}),
      },
    });
    if (patch.fields) await writeFields(tx, org.id, id, patch.fields);
    if (patch.agentIds) await setAgents(tx, org.id, id, patch.agentIds);
  });
  await audit(org.id, userId, "questionnaire.update", "Questionnaire", id, { changed: Object.keys(patch) });
  return mustGet(org.db, id);
}

export async function deleteQuestionnaire(org: Org, userId: number | null, id: string) {
  await mustGet(org.db, id);
  await org.db.$transaction(async (tx) => {
    await tx.agent.updateMany({ where: { organizationId: org.id, questionnaireId: id }, data: { questionnaireId: null } });
    await tx.questionnaire.update({ where: { id }, data: { deletedAt: new Date(), active: false } });
  });
  await audit(org.id, userId, "questionnaire.delete", "Questionnaire", id);
}

const fieldInputOf = (f: FieldView) => ({ key: f.key, label: f.label, prompt: f.prompt, type: f.type, required: f.required, options: f.options, validation: f.validation, conditions: f.conditions });

const toInput = (q: QuestionnaireView, name: string, isTemplate: boolean): QuestionnaireInputT =>
  QuestionnaireInput.parse({ name, description: q.description, active: true, isTemplate, scoring: q.scoring, fields: q.fields.map(fieldInputOf) });

export async function duplicateQuestionnaire(org: Org, userId: number | null, id: string, opts: { asTemplate?: boolean; name?: string } = {}) {
  const q = await mustGet(org.db, id);
  const name = (opts.name ?? (opts.asTemplate ? `${q.name} (template)` : `${q.name} (copy)`)).slice(0, 120);
  return createQuestionnaire(org, userId, toInput(q, name, Boolean(opts.asTemplate)));
}

/** A built-in template (src/lib/intel/templates.ts) or a saved one becomes a new, editable questionnaire. */
export async function createFromTemplate(org: Org, userId: number | null, template: { name: string; description?: string | null; fields: unknown[]; scoring?: unknown }) {
  return createQuestionnaire(org, userId, { name: template.name, description: template.description ?? null, active: true, isTemplate: false, fields: template.fields, scoring: template.scoring });
}

/** Insert or replace one question (matched by id, else by key). */
export async function upsertField(org: Org, userId: number | null, questionnaireId: string, raw: unknown) {
  const field = FieldInput.parse(raw);
  const q = await mustGet(org.db, questionnaireId);
  const fields = q.fields.map((f) => FieldInput.parse(fieldInputOf(f)));
  const at = fields.findIndex((f, i) => (field.id ? q.fields[i].id === field.id : f.key === field.key));
  const scoring = { ...q.scoring, rules: q.scoring.rules.map((r) => ({ ...r })) };
  if (at >= 0) {
    // A renamed key: the old row is matched by id; carry conditions and scoring rules over to the new key.
    const oldKey = fields[at].key;
    fields[at] = { ...field, id: undefined };
    if (oldKey !== field.key) {
      for (const f of fields) for (const c of f.conditions) if (c.dependsOnKey === oldKey) c.dependsOnKey = field.key;
      for (const r of scoring.rules) if (r.fieldKey === oldKey) r.fieldKey = field.key;
    }
  } else fields.push({ ...field, id: undefined });
  assertValid(fields, scoring as ScoringInputT);
  if (at >= 0 && fields[at].key !== q.fields[at].key) {
    // Key changed on an existing question: rename in place to keep its answers linked.
    await org.db.questionnaireField.update({ where: { id: q.fields[at].id }, data: { key: field.key } });
  }
  return updateQuestionnaire(org, userId, questionnaireId, { fields, scoring });
}

export async function deleteField(org: Org, userId: number | null, questionnaireId: string, fieldId: string) {
  const q = await mustGet(org.db, questionnaireId);
  const target = q.fields.find((f) => f.id === fieldId);
  if (!target) throw notFound("Question");
  const fields = q.fields
    .filter((f) => f.id !== fieldId)
    .map((f) => FieldInput.parse({ ...fieldInputOf(f), conditions: f.conditions.filter((c) => c.dependsOnKey !== target.key) }));
  const scoring = { ...q.scoring, rules: q.scoring.rules.filter((r) => r.fieldKey !== target.key) };
  return updateQuestionnaire(org, userId, questionnaireId, { fields, scoring });
}

/** Move a question one place up or down. Conditions must still point to earlier questions. */
export async function moveField(org: Org, userId: number | null, questionnaireId: string, fieldId: string, dir: -1 | 1) {
  const q = await mustGet(org.db, questionnaireId);
  const i = q.fields.findIndex((f) => f.id === fieldId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= q.fields.length) return q;
  const order = [...q.fields];
  [order[i], order[j]] = [order[j], order[i]];
  return reorderFields(org, userId, questionnaireId, order.map((f) => f.key));
}

export async function reorderFields(org: Org, userId: number | null, questionnaireId: string, keys: string[]) {
  const q = await mustGet(org.db, questionnaireId);
  if (keys.length !== q.fields.length || new Set(keys).size !== keys.length || !keys.every((k) => q.fields.some((f) => f.key === k))) {
    throw new ApiError(422, "validation_failed", "The new order must list every question once.");
  }
  const fields = keys.map((k) => FieldInput.parse(fieldInputOf(q.fields.find((f) => f.key === k)!)));
  return updateQuestionnaire(org, userId, questionnaireId, { fields });
}

export async function setConditions(org: Org, userId: number | null, questionnaireId: string, fieldId: string, conditions: unknown) {
  const q = await mustGet(org.db, questionnaireId);
  const target = q.fields.find((f) => f.id === fieldId);
  if (!target) throw notFound("Question");
  const fields = q.fields.map((f) => FieldInput.parse(f.id === fieldId ? { ...fieldInputOf(f), conditions } : fieldInputOf(f)));
  return updateQuestionnaire(org, userId, questionnaireId, { fields });
}

export async function assignToAgents(org: Org, userId: number | null, questionnaireId: string, agentIds: number[]) {
  return updateQuestionnaire(org, userId, questionnaireId, { agentIds });
}

export async function setScoring(org: Org, userId: number | null, questionnaireId: string, scoring: unknown) {
  return updateQuestionnaire(org, userId, questionnaireId, { scoring });
}
