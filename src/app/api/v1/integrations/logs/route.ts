import { apiAuth } from "@/lib/api/auth";
import { ok, withApi } from "@/lib/api/errors";
import { pageParams, paged } from "@/lib/api/pagination";
import { MANAGERS } from "@/lib/roles";

const STATUSES = ["queued", "running", "success", "retrying", "failed"];

/** GET /api/v1/integrations/logs — delivery log. Filters: integrationId, status, event. Payloads are not returned. */
export const GET = withApi(async (req) => {
  const ctx = await apiAuth(req, { roles: MANAGERS, feature: "integrations" });
  const url = new URL(req.url);
  const p = pageParams(url);
  const integrationId = url.searchParams.get("integrationId");
  const status = url.searchParams.get("status");
  const event = url.searchParams.get("event");
  const where = {
    ...(integrationId && /^[0-9a-f-]{36}$/i.test(integrationId) ? { integrationId } : {}),
    ...(status && STATUSES.includes(status) ? { status } : {}),
    ...(event ? { event: event.slice(0, 40) } : {}),
  };
  const [rows, total] = await Promise.all([
    ctx.db.automationLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: p.skip,
      take: p.take,
      select: { id: true, integrationId: true, event: true, idempotencyKey: true, status: true, attempts: true, nextAttemptAt: true, responseCode: true, error: true, durationMs: true, createdAt: true, updatedAt: true, integration: { select: { name: true, type: true } } },
    }),
    ctx.db.automationLog.count({ where }),
  ]);
  return ok(paged(rows, p, total));
});
