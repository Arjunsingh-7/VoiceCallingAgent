import { z } from "zod";
import { apiAuth } from "@/lib/api/auth";
import { badRequest, ok, readBody, withApi } from "@/lib/api/errors";
import { pageParams, paged } from "@/lib/api/pagination";
import { createExportJob, FiltersSchema } from "@/lib/exports/jobs";
import { MANAGERS } from "@/lib/roles";

const Input = z.object({ format: z.enum(["xlsx", "csv"]).default("xlsx"), report: z.enum(["records", "qa"]).default("records"), filters: FiltersSchema.default({}) });

const view = (j: { id: string; status: string; format: string; filters: unknown; rowCount: number | null; fileName: string | null; error: string | null; createdAt: Date; finishedAt: Date | null; expiresAt: Date | null }) => ({
  id: j.id, status: j.status, format: j.format, filters: j.filters, rowCount: j.rowCount, fileName: j.fileName, error: j.error,
  createdAt: j.createdAt, finishedAt: j.finishedAt, expiresAt: j.expiresAt,
  downloadUrl: j.status === "done" ? `/api/v1/exports/${j.id}/download` : null,
});

const SELECT = { id: true, status: true, format: true, filters: true, rowCount: true, fileName: true, error: true, createdAt: true, finishedAt: true, expiresAt: true } as const;

/** POST /api/v1/exports — queue an Excel / CSV export (built in the background). */
export const POST = withApi(async (req) => {
  const ctx = await apiAuth(req, { roles: MANAGERS });
  if (ctx.userId === null) throw badRequest("Exports are tied to a person: sign in to request one (API tokens can read conversations instead).");
  const input = Input.parse(await readBody(req));
  const { id } = await createExportJob({ id: ctx.orgId, db: ctx.db }, ctx.userId, input);
  const job = await ctx.db.exportJob.findUnique({ where: { id }, select: SELECT });
  return ok({ data: job ? view(job) : { id, status: "queued" } }, 202);
});

/** GET /api/v1/exports — the workspace's exports, newest first. */
export const GET = withApi(async (req) => {
  const ctx = await apiAuth(req);
  const p = pageParams(new URL(req.url));
  const [rows, total] = await Promise.all([ctx.db.exportJob.findMany({ orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take, select: SELECT }), ctx.db.exportJob.count()]);
  return ok(paged(rows.map(view), p, total));
});
