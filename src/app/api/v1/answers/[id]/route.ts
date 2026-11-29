import { z } from "zod";
import { apiAuth } from "@/lib/api/auth";
import { badRequest, notFound, ok, readBody, withApi } from "@/lib/api/errors";
import { editAnswer } from "@/lib/intel/answers";
import { ANSWER_STATUSES } from "@/lib/intel/types";
import { MANAGERS } from "@/lib/roles";

type Ctx = { params: Promise<{ id: string }> };

const Patch = z
  .object({
    value: z.string().trim().max(2000).optional(),
    status: z.enum(ANSWER_STATUSES).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .refine((p) => p.value !== undefined || p.status !== undefined || p.note !== undefined, "Send value, status or note");

/** PATCH /api/v1/answers/:id — correct or verify one answer. Creates a new version; the old one stays in history. */
export const PATCH = withApi<Ctx>(async (req, { params }) => {
  const ctx = await apiAuth(req, { roles: MANAGERS });
  if (ctx.userId === null) throw badRequest("Corrections record who made them: sign in to edit answers (API tokens cannot).");
  const id = (await params).id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound("Answer");
  const input = Patch.parse(await readBody(req));
  if (!(await ctx.db.extractedAnswer.findUnique({ where: { id }, select: { id: true } }))) throw notFound("Answer");
  const a = await editAnswer({ id: ctx.orgId, db: ctx.db }, id, ctx.userId, input);
  return ok({ data: a });
});
