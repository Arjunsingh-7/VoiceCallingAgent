"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import { emailConfigured, sendEmail } from "@/lib/email";
import { hit } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { SUPPORT_LIMITS, categoryLabel, parseTicket } from "@/lib/support";
import type { ActionState } from "../actions";

const ok = (msg: string): ActionState => ({ ok: msg, at: Date.now() });
const fail = (msg: string): ActionState => ({ error: msg, at: Date.now() });

/**
 * A workspace member opens a support ticket. Reads and writes go only through the member's tenant client
 * (`user.db`), so the ticket always belongs to their own workspace. Limits: 10 new tickets per workspace per
 * 24 hours and 3 per member per 10 minutes. The audit entry and the platform e-mail never contain the message.
 */
export async function openTicket(_p: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = parseTicket(fd);
  if (!parsed.success) return fail(parsed.error.issues.map((i) => i.message).join(" · "));
  const t = parsed.data;

  // Quick per-instance brake first, then the database counts (they hold across server instances).
  if (!hit(`support:${user.id}`, SUPPORT_LIMITS.perUserPer10Min * 2, 10 * 60_000).ok) return fail("Too many tickets in a short time. Wait a few minutes.");
  const now = Date.now();
  const [orgDay, userRecent] = await Promise.all([
    user.db.supportTicket.count({ where: { createdAt: { gte: new Date(now - 86_400_000) } } }),
    user.db.supportTicket.count({ where: { userId: user.id, createdAt: { gte: new Date(now - 10 * 60_000) } } }),
  ]);
  if (orgDay >= SUPPORT_LIMITS.perOrgPerDay) return fail(`Your workspace has opened ${SUPPORT_LIMITS.perOrgPerDay} tickets in the last 24 hours. Please add details to an existing ticket or try again tomorrow.`);
  if (userRecent >= SUPPORT_LIMITS.perUserPer10Min) return fail("You opened several tickets just now. Wait 10 minutes before opening another.");

  const row = await user.db.supportTicket.create({
    data: { userId: user.id, category: t.category, subject: t.subject, message: t.message, pagePath: t.pagePath, status: "open" } as never,
    select: { id: true },
  });
  await audit(user.orgId, user.id, "support.opened", "SupportTicket", row.id, { category: t.category });

  // Tell the platform owner(s) after the response is sent. Never fails the action.
  const orgName = user.orgName.replace(/\s+/g, " ").trim().slice(0, 120);
  after(async () => {
    try {
      await notifyPlatform(orgName, t.category, t.subject);
    } catch {
      /* e-mail is best effort */
    }
  });

  revalidatePath("/app/support");
  revalidatePath("/app/admin/support");
  revalidatePath("/app/admin");
  return ok(`Ticket #${row.id} sent. We will reply here.`);
}

/** E-mail to the platform owners: workspace, category, subject and a link only (never the message). */
async function notifyPlatform(orgName: string, category: string, subject: string) {
  if (!emailConfigured()) return;
  const owners = await prisma.user.findMany({
    where: { role: "SUPER_ADMIN", active: true, organization: { usePlatformKeys: true, active: true } },
    select: { email: true },
    take: 10,
  });
  if (!owners.length) return;
  const text = `New support ticket\n\nWorkspace: ${orgName}\nCategory: ${categoryLabel(category)}\nSubject: ${subject}\n\nOpen it in the admin console: ${siteUrl()}/app/admin/support`;
  await Promise.all(owners.map((o) => sendEmail(o.email, `Support ticket from ${orgName.slice(0, 60)}: ${subject.slice(0, 80)}`, text).catch(() => false)));
}
