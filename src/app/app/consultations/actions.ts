"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/guard";
import { audit } from "@/lib/audit";
import { isConsultationStatus } from "@/lib/consultation-logic";
import { emitEvent } from "@/lib/automation/events";
import { kickAutomation } from "@/lib/automation/deliver";
import { TEAM } from "@/lib/roles";
import type { ActionState } from "../actions";

const ok = (msg: string): ActionState => ({ ok: msg, at: Date.now() });
const fail = (msg: string): ActionState => ({ error: msg, at: Date.now() });

/** Mark a consultation contacted / done / cancelled. Only this workspace's own rows (tenant client). */
export async function setConsultationStatus(_p: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser(TEAM);
  const id = Number(fd.get("id"));
  const status = String(fd.get("status") ?? "");
  if (!Number.isSafeInteger(id) || id <= 0 || !isConsultationStatus(status)) return fail("Choose a status.");
  const res = await user.db.consultation.updateMany({ where: { id }, data: { status } });
  if (res.count !== 1) return fail("Consultation not found.");
  const c = await user.db.consultation.findUnique({ where: { id }, select: { id: true, updatedAt: true, callId: true, isTest: true, status: true, name: true, phone: true, email: true, topic: true, preferredLabel: true } });
  // Keeps the customer's Google Sheet row in step (same Consultation ID → row updated, not added).
  if (c) {
    await emitEvent({ id: user.orgId, db: user.db }, "consultation.requested", { consultationId: c.id, callId: c.callId, isTest: c.isTest, name: c.name, phone: c.phone, email: c.email, topic: c.topic, preferredLabel: c.preferredLabel, status: c.status, response: "interested" }, `${c.id}:${c.updatedAt.getTime()}`);
    kickAutomation();
  }
  await audit(user.orgId, user.id, "consultation.status", "Consultation", id, { status });
  revalidatePath("/app/consultations");
  return ok("Status saved.");
}
