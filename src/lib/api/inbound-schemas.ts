import { z } from "zod";

/** Request bodies of the incoming automation API (n8n, Zapier, Make, your own code). Pure: unit-tested. */

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);

export const contactUpsertSchema = z.object({
  phone: z.string().trim().min(5).max(30),
  name: text(120),
  email: z.string().trim().email().max(160).optional(),
  company: text(120),
  city: text(80),
  notes: text(2000),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(30)).max(10).optional(),
  /** true = the person agreed to be called by the AI agent (e.g. a ticked box on your lead form); false = withdrawn. */
  consent: z.boolean().optional(),
  source: z.string().trim().regex(/^[a-z0-9_.:-]{1,40}$/i, "source: letters, digits and _ . : - only").optional(),
  agentId: z.number().int().positive().optional(),
  fields: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), z.union([z.string().max(300), z.number(), z.boolean()])).optional()
    .refine((f) => !f || Object.keys(f).length <= 30, "At most 30 fields"),
});
export type ContactUpsert = z.infer<typeof contactUpsertSchema>;

export const callRequestSchema = z
  .object({
    contactId: z.number().int().positive().optional(),
    phone: z.string().trim().min(5).max(30).optional(),
    agentId: z.number().int().positive().optional(),
    /** "now" places the call at once when the rules allow it; "queue" (default) lets the dialer call in order. */
    mode: z.enum(["now", "queue"]).default("queue"),
    /** queue only: do not call before this time. */
    at: z.string().datetime({ offset: true }).optional(),
  })
  .refine((b) => b.contactId || b.phone, { message: "Send contactId or phone", path: ["contactId"] });
export type CallRequest = z.infer<typeof callRequestSchema>;

export const callbackSchema = z.object({
  at: z.string().datetime({ offset: true }),
  note: text(500),
  agentId: z.number().int().positive().optional(),
});

/** A callback / queued time must be in the future (1 minute slack) and within 90 days. */
export function checkFuture(at: Date, now = new Date()): string | null {
  if (Number.isNaN(at.getTime())) return "Invalid time.";
  if (at.getTime() < now.getTime() - 60_000) return "The time is in the past.";
  if (at.getTime() > now.getTime() + 90 * 86_400_000) return "The time is more than 90 days ahead.";
  return null;
}

/** Merge incoming lead fields into the contact's existing ones (strings, max 300 characters each). */
export function mergeFields(current: unknown, incoming: Record<string, string | number | boolean> | undefined) {
  if (!incoming || !Object.keys(incoming).length) return undefined;
  const base = current && typeof current === "object" && !Array.isArray(current) ? (current as Record<string, unknown>) : {};
  const add = Object.fromEntries(Object.entries(incoming).map(([k, v]) => [k, String(v).trim().slice(0, 300)]).filter(([, v]) => v));
  return { ...base, ...add };
}
