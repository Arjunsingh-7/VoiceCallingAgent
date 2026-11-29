import { apiAuth } from "@/lib/api/auth";
import { ok, withApi } from "@/lib/api/errors";
import { analytics } from "@/lib/intel-admin/conversations";
import { getSettings } from "@/lib/settings";

/** GET /api/v1/conversation-intelligence/analytics?days=7|30|90 — score distribution, per-question and per-agent results. */
export const GET = withApi(async (req) => {
  const ctx = await apiAuth(req);
  const d = Number(new URL(req.url).searchParams.get("days"));
  const s = await getSettings(ctx.orgId);
  return ok({ data: await analytics(ctx.db, s.timezone, [7, 30, 90].includes(d) ? d : 30) });
});
