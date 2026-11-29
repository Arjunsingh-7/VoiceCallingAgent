import "server-only";
import { prisma } from "./db";

/**
 * Backend fault log for the platform owner (Admin → Support & Health). Privacy by design: it stores the
 * workspace id, an area and a SCRUBBED message only — phone numbers, emails, links, keys and long ids are
 * removed — so the owner can see that something broke and where, without seeing any customer's data.
 * Never throws: logging must not break the request it describes.
 */

export type OpsArea = "webhook" | "tool" | "call" | "dialer" | "sync" | "analysis" | "automation" | "wallet" | "payment" | "numbers" | "test_call" | "other";

/** Remove anything that could identify a person or unlock an account. Pure (unit-tested). */
export function scrub(text: string): string {
  return String(text)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/https?:\/\/\S+/gi, "[link]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[id]")
    .replace(/\b(sk|pk|rzp|mv|key|whsec|Bearer)[-_ ][A-Za-z0-9_\-.]{6,}/gi, "[secret]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[number]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[token]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

export async function logOps(area: OpsArea, error: unknown, ctx: { orgId?: number | null; callId?: number | null; level?: "error" | "warn" } = {}): Promise<void> {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : JSON.stringify(error ?? "unknown");
  try {
    await prisma.opsEvent.create({
      data: { area, level: ctx.level ?? "error", message: scrub(raw) || "(no message)", organizationId: ctx.orgId ?? null, callId: ctx.callId ?? null },
    });
  } catch {
    /* the log itself must never fail a request */
  }
}

/** Keep the log small: faults older than 30 days are removed by the jobs tick. */
export async function pruneOps(days = 30): Promise<number> {
  const r = await prisma.opsEvent.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - days * 86_400_000) } } }).catch(() => ({ count: 0 }));
  return r.count;
}
