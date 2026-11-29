import { apiAuth } from "@/lib/api/auth";
import { notFound, ok, withApi } from "@/lib/api/errors";
import { getConversation } from "@/lib/intel-admin/conversations";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/v1/conversations/:id — call, analysis, questions, current answers, transcript and live events. */
export const GET = withApi<Ctx>(async (req, { params }) => {
  const ctx = await apiAuth(req);
  const url = new URL(req.url);
  const c = await getConversation(ctx.db, Number((await params).id), { history: url.searchParams.get("history") === "1" });
  if (!c) throw notFound("Conversation");
  return ok({ data: c });
});
