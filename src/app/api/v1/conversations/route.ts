import { apiAuth } from "@/lib/api/auth";
import { ok, withApi } from "@/lib/api/errors";
import { pageParams, paged } from "@/lib/api/pagination";
import { filtersFrom, listConversations } from "@/lib/intel-admin/conversations";
import { getSettings } from "@/lib/settings";

/**
 * GET /api/v1/conversations — calls with their current extracted answers, lead status and score.
 * Filters: q, from, to (YYYY-MM-DD, workspace time zone), agentId, questionnaireId, leadStatus, verification,
 * callIds (comma list), verifiedOnly=1. Pagination: page, pageSize (≤ 100).
 */
export const GET = withApi(async (req) => {
  const ctx = await apiAuth(req);
  const url = new URL(req.url);
  const p = pageParams(url);
  const s = await getSettings(ctx.orgId);
  const { rows, total } = await listConversations(ctx.db, filtersFrom(url.searchParams), s.timezone, p);
  return ok(paged(rows, p, total));
});
