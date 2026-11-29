import { apiAuth } from "@/lib/api/auth";
import { notFound, withApi } from "@/lib/api/errors";
import { audit } from "@/lib/audit";
import { readExportFile } from "@/lib/exports/jobs";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/v1/exports/:id/download — the file, only for this workspace and only until it expires. */
export const GET = withApi<Ctx>(async (req, { params }) => {
  const ctx = await apiAuth(req);
  const id = (await params).id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound("Export");
  const file = await readExportFile(ctx.db, id);
  if (!file) throw notFound("Export file (it may still be building or has expired)");
  await audit(ctx.orgId, ctx.userId, "export.download", "ExportJob", id, { via: ctx.via });
  const safeName = file.fileName.replace(/[^\w.-]/g, "_");
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "Content-Length": String(file.data.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
