"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/auth/platform";
import { prisma } from "@/lib/db";
import { parseReply } from "@/lib/support";
import type { ActionState } from "../../actions";

const ok = (msg: string): ActionState => ({ ok: msg, at: Date.now() });
const fail = (msg: string): ActionState => ({ error: msg, at: Date.now() });

/**
 * Platform owner sets a ticket's status and writes / updates the reply the customer sees on Help & Support.
 * The platform admin role is re-checked first on every call. Audited in the admin's own workspace log with the
 * customer workspace id in the details (never the reply text).
 */
export async function replyToTicket(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin();
  const parsed = parseReply(fd);
  if (!parsed.success) return fail(parsed.error.issues.map((i) => i.message).join(" · "));
  const { id, status, reply } = parsed.data;

  const t = await prisma.supportTicket.findUnique({ where: { id }, select: { id: true, organizationId: true, adminReply: true } });
  if (!t) return fail("Ticket not found.");
  const nextReply = reply || null;
  const replyChanged = nextReply !== (t.adminReply ?? null);
  await prisma.supportTicket.update({
    where: { id },
    data: { status, ...(replyChanged ? { adminReply: nextReply, repliedAt: nextReply ? new Date() : null } : {}) },
  });
  await audit(admin.orgId, admin.id, "support.replied", "SupportTicket", id, { orgId: t.organizationId, status, replyChanged, hasReply: Boolean(nextReply) });

  revalidatePath("/app/admin/support");
  revalidatePath("/app/admin");
  revalidatePath("/app/support");
  return ok(replyChanged ? (nextReply ? "Reply saved." : "Reply removed.") : "Status saved.");
}
