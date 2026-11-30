import { z } from "zod";

/**
 * Help & Support tickets: categories, statuses, limits and form parsing. Pure (no database; unit-tested in
 * test/support.test.ts). Pages and actions live in src/app/app/support and src/app/app/admin/support.
 */

export const SUPPORT_CATEGORIES = ["calls", "number", "payment", "app", "other"] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export const CATEGORY_LABEL: Record<SupportCategory, string> = {
  calls: "Calls & AI agents",
  number: "Phone number",
  payment: "Payment & wallet",
  app: "App / website",
  other: "Something else",
};
export const categoryLabel = (c: string) => CATEGORY_LABEL[c as SupportCategory] ?? c;

/** Display order on the admin list: open first, then in progress, then resolved. */
export const SUPPORT_STATUSES = ["open", "in_progress", "resolved"] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];
export const STATUS_LABEL: Record<SupportStatus, string> = { open: "Open", in_progress: "In progress", resolved: "Resolved" };
export const statusLabel = (s: string) => STATUS_LABEL[s as SupportStatus] ?? s;
/** Badge colour per status (tones of src/app/app/_components/ui.tsx). */
export const STATUS_TONE: Record<SupportStatus, "amber" | "blue" | "green"> = { open: "amber", in_progress: "blue", resolved: "green" };

export const SUPPORT_LIMITS = {
  subject: 140,
  message: 4000,
  reply: 4000,
  pagePath: 200,
  /** New tickets per workspace in 24 hours. */
  perOrgPerDay: 10,
  /** New tickets per user in 10 minutes. */
  perUserPer10Min: 3,
} as const;

const PATH_CHARS = /^[A-Za-z0-9\-._~/%]+$/;

/**
 * The app page a problem happened on, reduced to a safe path: only paths inside the portal ("/app" or
 * "/app/…"), query string and #hash removed, no "..", "//" or odd characters, at most 200 characters.
 * A pasted full link ("https://…/app/calls?x=1") keeps only its path. Empty → null; not allowed → undefined.
 */
export function cleanPagePath(raw: unknown): string | null | undefined {
  if (typeof raw !== "string") return null;
  let s = raw.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) {
    try {
      s = new URL(s).pathname;
    } catch {
      return undefined;
    }
  }
  s = s.split(/[?#]/, 1)[0] ?? "";
  if (s.length > 1 && s.endsWith("/")) s = s.replace(/\/+$/, "");
  if (!s) return null;
  if (s !== "/app" && !s.startsWith("/app/")) return undefined;
  if (!PATH_CHARS.test(s) || s.includes("//") || s.split("/").some((seg) => seg === "." || seg === "..")) return undefined;
  if (s.length > SUPPORT_LIMITS.pagePath) return undefined;
  return s;
}

/** One line of text (subjects end up in e-mail subjects): collapses newlines and runs of spaces. */
const oneLine = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim() : v);
/** Multi-line text: trims and drops control characters other than newlines and tabs. */
const multiLine = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim() : v);

export const ticketSchema = z.object({
  category: z.enum(SUPPORT_CATEGORIES, { error: "Choose what the problem is about." }),
  subject: z.preprocess(oneLine, z.string({ message: "Enter a subject." })
    .min(3, "Enter a subject (at least 3 characters).")
    .max(SUPPORT_LIMITS.subject, `Keep the subject under ${SUPPORT_LIMITS.subject} characters.`)),
  message: z.preprocess(multiLine, z.string({ message: "Describe the problem." })
    .min(10, "Describe the problem (at least 10 characters).")
    .max(SUPPORT_LIMITS.message, `Keep the message under ${SUPPORT_LIMITS.message} characters.`)),
  pagePath: z.unknown().transform((v, ctx) => {
    const p = cleanPagePath(v);
    if (p === undefined) {
      ctx.addIssue({ code: "custom", message: "The page must be a link inside the app, like /app/calls." });
      return z.NEVER;
    }
    return p;
  }),
});
export type TicketInput = z.infer<typeof ticketSchema>;

const field = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : undefined;
};

export const parseTicket = (fd: FormData) =>
  ticketSchema.safeParse({ category: field(fd, "category"), subject: field(fd, "subject"), message: field(fd, "message"), pagePath: field(fd, "pagePath") ?? "" });

export const replySchema = z.object({
  id: z.coerce.number({ message: "Ticket not found." }).int("Ticket not found.").positive("Ticket not found.").max(2_147_483_647, "Ticket not found."),
  status: z.enum(SUPPORT_STATUSES, { error: "Choose a status." }),
  reply: z.preprocess(multiLine, z.string().max(SUPPORT_LIMITS.reply, `Keep the reply under ${SUPPORT_LIMITS.reply} characters.`)),
});
export type ReplyInput = z.infer<typeof replySchema>;

export const parseReply = (fd: FormData) => replySchema.safeParse({ id: field(fd, "id"), status: field(fd, "status"), reply: field(fd, "reply") ?? "" });

/** Admin list filters from the query string (anything unknown falls back to "all"). */
export function supportFilters(sp: { status?: string; category?: string; page?: string }) {
  const status = (SUPPORT_STATUSES as readonly string[]).includes(sp.status ?? "") ? (sp.status as SupportStatus) : ("all" as const);
  const category = (SUPPORT_CATEGORIES as readonly string[]).includes(sp.category ?? "") ? (sp.category as SupportCategory) : null;
  const page = Math.max(1, Math.min(10_000, Math.floor(Number(sp.page)) || 1));
  return { status, category, page };
}

/**
 * Paging across ordered groups (open, then in progress, then resolved; newest first inside each): given the
 * row count of every group, which slice of each group fills page `page` of size `size`.
 */
export function groupSlices(counts: number[], page: number, size: number): { group: number; skip: number; take: number }[] {
  let skip = Math.max(0, (page - 1) * size);
  let take = size;
  const out: { group: number; skip: number; take: number }[] = [];
  for (let i = 0; i < counts.length && take > 0; i++) {
    const c = Math.max(0, counts[i]);
    if (skip >= c) {
      skip -= c;
      continue;
    }
    const n = Math.min(take, c - skip);
    out.push({ group: i, skip, take: n });
    take -= n;
    skip = 0;
  }
  return out;
}
