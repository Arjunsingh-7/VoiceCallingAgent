import "server-only";
import { z } from "zod";
import { emitEvent } from "../automation/events";
import { runAfterResponse } from "../automation/schedule";
import { prisma } from "../db";
import { ANSWER_STATUSES, LEAD_STATUSES, type ConversationFilters } from "../intel/types";
import { forOrg, type TenantDb } from "../tenant";
import { CONTENT_TYPES, buildCsv, buildXlsx, exportFileName } from "./files";
import { MAX_EXPORT_ROWS, countRows, exportRows, qaRows } from "./rows";

/**
 * Excel / CSV exports as background jobs: createExportJob() queues an ExportJob and returns at once; the file
 * is built after the response (or by the cron tick), stored for 24 hours and downloaded only through an
 * authorised, workspace-scoped route. A job is never reported "done" before its file is saved.
 */

export const EXPORT_TTL_MS = 24 * 3_600_000;
const STALE_RUNNING_MS = 10 * 60_000;
const MAX_ATTEMPTS = 3;

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const FiltersSchema = z
  .object({
    q: z.string().trim().max(80).optional(),
    from: ymd.optional(),
    to: ymd.optional(),
    agentId: z.number().int().positive().optional(),
    questionnaireId: z.string().uuid().optional(),
    leadStatus: z.enum(LEAD_STATUSES).optional(),
    verification: z.enum(ANSWER_STATUSES).optional(),
    callIds: z.array(z.number().int().positive()).max(5000).optional(),
    verifiedOnly: z.boolean().optional(),
  })
  .strict();

const InputSchema = z.object({ format: z.enum(["xlsx", "csv"]), report: z.enum(["records", "qa"]), filters: FiltersSchema });

export class ExportError extends Error {}

export async function createExportJob(
  org: { id: number; db: TenantDb },
  userId: number,
  input: { format: "xlsx" | "csv"; report: "records" | "qa"; filters: ConversationFilters },
): Promise<{ id: string }> {
  const parsed = InputSchema.safeParse(input);
  if (!parsed.success) throw new ExportError(`Invalid export: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  const { format, report, filters } = parsed.data;
  const n = await countRows(org.db, filters);
  if (n === 0) throw new ExportError("No conversations match these filters.");
  if (n > MAX_EXPORT_ROWS) throw new ExportError(`That is ${n.toLocaleString("en-IN")} conversations; an export holds up to ${MAX_EXPORT_ROWS.toLocaleString("en-IN")}. Narrow the date range.`);
  const job = await org.db.exportJob.create({ data: { format, filters: { ...filters, report }, requestedById: userId, status: "queued" } as never });
  await emitEvent(org, "export.requested", { exportId: job.id, format, report, filters, requestedById: userId, matching: n }, job.id);
  runAfterResponse("export", () => runPendingExports(2));
  return { id: job.id };
}

type StoredFilters = ConversationFilters & { report?: "records" | "qa" };

/** Build the file for one claimed job. Pure of side effects except the final update. */
async function buildJob(job: { id: string; organizationId: number; format: string; filters: unknown }) {
  const db = forOrg(job.organizationId);
  const stored = (job.filters ?? {}) as StoredFilters;
  const { report = "records", ...filters } = stored;
  const format = job.format === "csv" ? "csv" : "xlsx";
  let data: Buffer;
  let rowCount: number;
  if (format === "csv") {
    const sheet = report === "qa" ? await qaRows(db, filters) : await exportRows(db, filters);
    data = buildCsv(sheet.columns, sheet.rows);
    rowCount = sheet.rows.length;
  } else {
    const records = await exportRows(db, filters);
    const sheets = [{ name: "Records", columns: records.columns, rows: records.rows }];
    if (report === "qa") {
      const qa = await qaRows(db, filters);
      sheets.push({ name: "Answers", columns: qa.columns, rows: qa.rows });
    }
    data = await buildXlsx(sheets);
    rowCount = records.rows.length;
  }
  return { data, rowCount, fileName: exportFileName(format) };
}

/** Process queued exports (all workspaces). Each job is claimed atomically, so two runners never build it twice. */
export async function runPendingExports(limit = 3): Promise<number> {
  const now = new Date();
  // A runner that died mid-build: give the job back (up to MAX_ATTEMPTS).
  await prisma.exportJob.updateMany({ where: { status: "running", startedAt: { lt: new Date(now.getTime() - STALE_RUNNING_MS) }, attempts: { lt: MAX_ATTEMPTS } }, data: { status: "queued" } });
  await prisma.exportJob.updateMany({ where: { status: "running", startedAt: { lt: new Date(now.getTime() - STALE_RUNNING_MS) }, attempts: { gte: MAX_ATTEMPTS } }, data: { status: "failed", error: "The export took too long. Try a smaller date range.", finishedAt: now } });
  const queued = await prisma.exportJob.findMany({ where: { status: "queued" }, orderBy: { createdAt: "asc" }, take: limit, select: { id: true } });
  let done = 0;
  for (const { id } of queued) {
    const claim = await prisma.exportJob.updateMany({ where: { id, status: "queued" }, data: { status: "running", startedAt: new Date(), attempts: { increment: 1 } } });
    if (claim.count !== 1) continue;
    const job = await prisma.exportJob.findUnique({ where: { id }, select: { id: true, organizationId: true, format: true, filters: true } });
    if (!job) continue;
    try {
      const { data, rowCount, fileName } = await buildJob(job);
      await prisma.exportJob.update({
        where: { id },
        data: { status: "done", file: new Uint8Array(data), rowCount, fileName, finishedAt: new Date(), expiresAt: new Date(Date.now() + EXPORT_TTL_MS), error: null },
      });
      done++;
    } catch (e) {
      await prisma.exportJob.update({ where: { id }, data: { status: "failed", error: (e instanceof Error ? e.message : "Export failed").slice(0, 500), finishedAt: new Date() } });
    }
  }
  return done;
}

/** Files past their 24 hours: drop the bytes, keep the record. */
export async function expireExports(now = new Date()) {
  const r = await prisma.exportJob.updateMany({ where: { status: "done", expiresAt: { lt: now } }, data: { status: "expired", file: null } });
  return r.count;
}

/** The file, only for this workspace and only while it is ready and not expired. */
export async function readExportFile(db: TenantDb, id: string): Promise<{ fileName: string; contentType: string; data: Buffer } | null> {
  if (!z.string().uuid().safeParse(id).success) return null;
  const job = await db.exportJob.findUnique({ where: { id }, select: { status: true, file: true, fileName: true, format: true, expiresAt: true } });
  if (!job || job.status !== "done" || !job.file || (job.expiresAt && job.expiresAt < new Date())) return null;
  const format = job.format === "csv" ? "csv" : "xlsx";
  return { fileName: job.fileName ?? exportFileName(format), contentType: CONTENT_TYPES[format], data: Buffer.from(job.file) };
}
