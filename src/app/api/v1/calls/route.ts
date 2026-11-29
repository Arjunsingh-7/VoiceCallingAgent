import { apiAuth } from "@/lib/api/auth";
import { ok, readBody, withApi } from "@/lib/api/errors";
import { requestCall } from "@/lib/api/inbound";
import { MANAGERS } from "@/lib/roles";

/**
 * POST /api/v1/calls — ask for an outbound call. 201 { status: "started", callId } or 202 { status: "queued" }.
 * Refusals are 409 { error: { code: "call_refused", details: { reason } } } (no consent, Do-Not-Call, hours …).
 */
export const POST = withApi(async (req) => {
  const ctx = await apiAuth(req, { roles: MANAGERS, feature: "integrations" });
  const r = await requestCall(ctx, await readBody(req, 10_000));
  return ok({ data: r }, r.status === "started" ? 201 : 202);
});
