import { apiAuth } from "@/lib/api/auth";
import { ok, readBody, withApi } from "@/lib/api/errors";
import { pageParams, paged } from "@/lib/api/pagination";
import { createQuestionnaire, listQuestionnaires } from "@/lib/intel-admin/questionnaires";
import { MANAGERS } from "@/lib/roles";

/** GET /api/v1/questionnaires — list (paginated); ?templates=1|0 to filter. */
export const GET = withApi(async (req) => {
  const ctx = await apiAuth(req);
  const url = new URL(req.url);
  const p = pageParams(url);
  const t = url.searchParams.get("templates");
  const { rows, total } = await listQuestionnaires(ctx.db, { templates: t === null ? undefined : t === "1", skip: p.skip, take: p.take });
  return ok(paged(rows, p, total));
});

/** POST /api/v1/questionnaires — create with its questions. */
export const POST = withApi(async (req) => {
  const ctx = await apiAuth(req, { roles: MANAGERS });
  const q = await createQuestionnaire({ id: ctx.orgId, db: ctx.db }, ctx.userId, await readBody(req));
  return ok({ data: q }, 201);
});
