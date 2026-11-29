import { apiAuth } from "@/lib/api/auth";
import { notFound, ok, readBody, withApi } from "@/lib/api/errors";
import { deleteQuestionnaire, getQuestionnaire, updateQuestionnaire } from "@/lib/intel-admin/questionnaires";
import { MANAGERS } from "@/lib/roles";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withApi<Ctx>(async (req, { params }) => {
  const ctx = await apiAuth(req);
  const q = await getQuestionnaire(ctx.db, (await params).id);
  if (!q) throw notFound("Questionnaire");
  return ok({ data: q });
});

/** PATCH — any of name, description, active, isTemplate, fields (full ordered list), scoring, agentIds. */
export const PATCH = withApi<Ctx>(async (req, { params }) => {
  const ctx = await apiAuth(req, { roles: MANAGERS });
  const q = await updateQuestionnaire({ id: ctx.orgId, db: ctx.db }, ctx.userId, (await params).id, await readBody(req));
  return ok({ data: q });
});

/** DELETE — soft delete (answers keep their history); agents using it are unassigned. */
export const DELETE = withApi<Ctx>(async (req, { params }) => {
  const ctx = await apiAuth(req, { roles: MANAGERS });
  await deleteQuestionnaire({ id: ctx.orgId, db: ctx.db }, ctx.userId, (await params).id);
  return ok({ data: { deleted: true } });
});
