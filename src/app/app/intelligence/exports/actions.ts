"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/guard";
import { PlanRequiredError, requireEntitlement } from "@/lib/billing/entitlement";
import { createExportJob, ExportError, FiltersSchema } from "@/lib/exports/jobs";
import { LEAD_STATUSES } from "@/lib/intel/types";
import { MANAGERS } from "@/lib/roles";

export type ExportState = { ok?: string; error?: string; at?: number } | undefined;

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const Form = z.object({
  format: z.enum(["xlsx", "csv"]),
  report: z.enum(["records", "qa"]),
  from: ymd,
  to: ymd,
  agentId: z.coerce.number().int().positive().optional(),
  questionnaireId: z.string().uuid().optional(),
  leadStatus: z.enum(LEAD_STATUSES).optional(),
  verifiedOnly: z.boolean(),
});

/** Queue an export; the file is built in the background and appears in the list below. */
export async function requestExportAction(_p: ExportState, fd: FormData): Promise<ExportState> {
  try {
    const user = await requireUser(MANAGERS);
    await requireEntitlement(user.orgId, "intelligence");
    const get = (k: string) => {
      const v = String(fd.get(k) ?? "").trim();
      return v === "" ? undefined : v;
    };
    const f = Form.parse({
      format: get("format") ?? "xlsx", report: get("report") ?? "records", from: get("from"), to: get("to"),
      agentId: get("agentId"), questionnaireId: get("questionnaireId"), leadStatus: get("leadStatus"), verifiedOnly: fd.get("verifiedOnly") === "on",
    });
    if (f.from && f.to && f.from > f.to) return { error: "The start date is after the end date.", at: Date.now() };
    const filters = FiltersSchema.parse({ from: f.from, to: f.to, agentId: f.agentId, questionnaireId: f.questionnaireId, leadStatus: f.leadStatus, verifiedOnly: f.verifiedOnly || undefined });
    await createExportJob({ id: user.orgId, db: user.db }, user.id, { format: f.format, report: f.report, filters });
    revalidatePath("/app/intelligence/exports");
    return { ok: "Export queued. It appears below when it is ready (usually a few seconds).", at: Date.now() };
  } catch (e) {
    if (e instanceof ExportError || e instanceof PlanRequiredError) return { error: e.message, at: Date.now() };
    if (e instanceof z.ZodError) return { error: "Check the export options.", at: Date.now() };
    console.error("[export]", e instanceof Error ? e.message : e);
    return { error: "Could not queue the export. Please try again.", at: Date.now() };
  }
}
