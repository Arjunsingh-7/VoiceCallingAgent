import { apiAuth } from "@/lib/api/auth";
import { ok, readBody, withApi } from "@/lib/api/errors";
import { upsertContact } from "@/lib/api/inbound";
import { MANAGERS } from "@/lib/roles";

/** POST /api/v1/contacts — create or update a contact by phone (needs a read+write token). 201 created, 200 updated. */
export const POST = withApi(async (req) => {
  const ctx = await apiAuth(req, { roles: MANAGERS, feature: "integrations" });
  const r = await upsertContact(ctx, await readBody(req, 50_000));
  return ok({ data: r.contact, created: r.created }, r.created ? 201 : 200);
});
