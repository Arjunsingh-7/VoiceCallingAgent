import { apiAuth } from "@/lib/api/auth";
import { badRequest, ok, readBody, withApi } from "@/lib/api/errors";
import { scheduleCallback } from "@/lib/api/inbound";
import { MANAGERS } from "@/lib/roles";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/v1/contacts/{id}/callback — { at, note?, agentId? }: the dialer calls them back at that time. */
export const POST = withApi<Ctx>(async (req, { params }) => {
  const ctx = await apiAuth(req, { roles: MANAGERS, feature: "integrations" });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) throw badRequest("Invalid contact id.");
  const r = await scheduleCallback(ctx, id, await readBody(req, 10_000));
  return ok({ data: r }, 201);
});
