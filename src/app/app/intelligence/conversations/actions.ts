"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/guard";
import { PlanRequiredError, requireEntitlement } from "@/lib/billing/entitlement";
import { createExportJob, ExportError, FiltersSchema } from "@/lib/exports/jobs";
import { editAnswer, verifyConversation } from "@/lib/intel/answers";
import { ANSWER_STATUSES } from "@/lib/intel/types";
import { MANAGERS } from "@/lib/roles";

export type ConvState = { ok?: string; error?: string; at?: number } | undefined;

const message = (e: unknown) =>
  e instanceof ExportError || e instanceof PlanRequiredError ? e.message : e instanceof z.ZodError ? e.issues.map((i) => i.message).join(" · ") : "Could not complete that. Please try again.";

/** Bulk export from the data table: selected rows, or everything matching the current filters. */
export async function exportFromTableAction(_p: ConvState, fd: FormData): Promise<ConvState> {
  let id: string;
  try {
    const user = await requireUser(MANAGERS);
    await requireEntitlement(user.orgId, "intelligence");
    const format = z.enum(["xlsx", "csv"]).parse(String(fd.get("format") ?? "xlsx"));
    const report = z.enum(["records", "qa"]).parse(String(fd.get("report") ?? "records"));
    const raw = JSON.parse(String(fd.get("filters") ?? "{}")) as Record<string, unknown>;
    const ids = String(fd.get("callIds") ?? "").split(",").map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
    const filters = FiltersSchema.parse(ids.length ? { callIds: ids } : raw);
    id = (await createExportJob({ id: user.orgId, db: user.db }, user.id, { format, report, filters })).id;
  } catch (e) {
    if (!(e instanceof ExportError || e instanceof PlanRequiredError || e instanceof z.ZodError)) console.error("[export from table]", e instanceof Error ? e.message : e);
    return { error: message(e), at: Date.now() };
  }
  revalidatePath("/app/intelligence/exports");
  redirect(`/app/intelligence/exports?queued=${id}`);
}

const EditInput = z.object({
  answerId: z.string().uuid(),
  callId: z.coerce.number().int().positive(),
  value: z.string().trim().max(2000).optional(),
  status: z.enum(ANSWER_STATUSES).optional(),
  note: z.string().trim().max(300).optional(),
});

/** Correct or re-classify one answer (a new version is created; the old one stays in the history). */
export async function editAnswerAction(_p: ConvState, fd: FormData): Promise<ConvState> {
  try {
    const user = await requireUser(MANAGERS);
    await requireEntitlement(user.orgId, "intelligence");
    const i = EditInput.parse({
      answerId: fd.get("answerId"), callId: fd.get("callId"),
      value: fd.get("value") === null ? undefined : String(fd.get("value")),
      status: fd.get("status") ? String(fd.get("status")) : undefined,
      note: fd.get("note") ? String(fd.get("note")) : undefined,
    });
    await editAnswer({ id: user.orgId, db: user.db }, i.answerId, user.id, { value: i.value, status: i.status, note: i.note });
    revalidatePath(`/app/intelligence/conversations/${i.callId}`);
    return { ok: "Saved as a new version.", at: Date.now() };
  } catch (e) {
    return { error: e instanceof Error && !(e instanceof z.ZodError) ? e.message.slice(0, 200) : message(e), at: Date.now() };
  }
}

/** Verify one answer as it is. */
export async function verifyAnswerAction(fd: FormData) {
  const user = await requireUser(MANAGERS);
  const i = EditInput.pick({ answerId: true, callId: true }).parse({ answerId: fd.get("answerId"), callId: fd.get("callId") });
  await editAnswer({ id: user.orgId, db: user.db }, i.answerId, user.id, { status: "verified" });
  revalidatePath(`/app/intelligence/conversations/${i.callId}`);
}

/** Verify every current extracted answer of a call. */
export async function verifyAllAction(fd: FormData) {
  const user = await requireUser(MANAGERS);
  const callId = z.coerce.number().int().positive().parse(fd.get("callId"));
  await verifyConversation({ id: user.orgId, db: user.db }, callId, user.id);
  revalidatePath(`/app/intelligence/conversations/${callId}`);
  revalidatePath("/app/intelligence/conversations");
}
