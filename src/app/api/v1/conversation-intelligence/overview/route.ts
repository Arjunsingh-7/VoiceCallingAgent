import { apiAuth } from "@/lib/api/auth";
import { ok, withApi } from "@/lib/api/errors";
import { overview } from "@/lib/intel-admin/conversations";
import { getSettings } from "@/lib/settings";

const daysOf = (url: URL) => {
  const d = Number(url.searchParams.get("days"));
  return [7, 30, 90].includes(d) ? d : 30;
};

/** GET /api/v1/conversation-intelligence/overview?days=7|30|90 — KPIs, answers per day, lead status, recent conversations. */
export const GET = withApi(async (req) => {
  const ctx = await apiAuth(req);
  const s = await getSettings(ctx.orgId);
  return ok({ data: await overview(ctx.db, s.timezone, daysOf(new URL(req.url))) });
});
