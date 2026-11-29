import { apiAuth } from "@/lib/api/auth";
import { notFound, ok, withApi } from "@/lib/api/errors";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/v1/exports/:id — status of one export (file bytes are never included). */
export const GET = withApi<Ctx>(async (req, { params }) => {
  const ctx = await apiAuth(req);
  const id = (await params).id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound("Export");
  const j = await ctx.db.exportJob.findUnique({
    where: { id },
    select: { id: true, status: true, format: true, filters: true, rowCount: true, fileName: true, error: true, createdAt: true, startedAt: true, finishedAt: true, expiresAt: true },
  });
  if (!j) throw notFound("Export");
  return ok({ data: { ...j, downloadUrl: j.status === "done" ? `/api/v1/exports/${j.id}/download` : null } });
});
