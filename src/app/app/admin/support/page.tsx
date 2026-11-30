import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { Inbox, MessageSquareReply, ShieldCheck } from "lucide-react";
import { maskEmail } from "@/lib/admin/privacy";
import { requirePlatformAdmin } from "@/lib/auth/platform";
import { prisma } from "@/lib/db";
import { CATEGORY_LABEL, STATUS_LABEL, STATUS_TONE, SUPPORT_CATEGORIES, SUPPORT_LIMITS, SUPPORT_STATUSES, categoryLabel, groupSlices, statusLabel, supportFilters } from "@/lib/support";
import { formatDateTime } from "@/lib/util";
import { ActionForm } from "../../_components/ActionForm";
import { Badge, Card, CardHeader, Empty, PageTitle, Pager, Stat } from "../../_components/ui";
import { replyToTicket } from "./actions";

export const metadata: Metadata = { title: "Support tickets" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const TZ = "Asia/Kolkata";

/** Only what this page shows: no names, password hashes, calls, contacts, transcripts or recordings. */
const TICKET_FIELDS = {
  id: true, category: true, subject: true, message: true, pagePath: true, status: true, adminReply: true, repliedAt: true, createdAt: true,
  organization: { select: { id: true, name: true } },
  user: { select: { email: true } },
} as const;

/**
 * Support tickets from every workspace (platform owner only). Open tickets first, then in progress, then
 * resolved; newest first inside each. The opener's e-mail is masked.
 */
export default async function AdminSupportPage({ searchParams }: { searchParams: Promise<{ status?: string; category?: string; page?: string }> }) {
  await requirePlatformAdmin();
  const { status, category, page } = supportFilters(await searchParams);
  const base = category ? { category } : {};
  const groups = status === "all" ? [...SUPPORT_STATUSES] : [status];

  const [counts, openAll, progressAll] = await Promise.all([
    Promise.all(groups.map((s) => prisma.supportTicket.count({ where: { ...base, status: s } }))),
    prisma.supportTicket.count({ where: { status: "open" } }),
    prisma.supportTicket.count({ where: { status: "in_progress" } }),
  ]);
  const total = counts.reduce((a, b) => a + b, 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const slices = groupSlices(counts, page, PAGE_SIZE);
  const rows = (await Promise.all(slices.map((sl) => prisma.supportTicket.findMany({
    where: { ...base, status: groups[sl.group] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: sl.skip,
    take: sl.take,
    select: TICKET_FIELDS,
  })))).flat().map(({ user, ...t }) => ({ ...t, opener: maskEmail(user?.email) }));

  const query = (p: number) => `/app/admin/support?${new URLSearchParams({ ...(status !== "all" ? { status } : {}), ...(category ? { category } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;

  return (
    <>
      <PageTitle eyebrow="Platform" title="Support tickets" sub="Problems reported by workspaces from Help & Support. Your reply appears on their Help & Support page." />
      <p className="mb-4 flex items-start gap-2 rounded-xl border border-line bg-card px-4 py-3 text-sm text-ink-2">
        <ShieldCheck size={17} className="mt-0.5 shrink-0 text-primary" />
        <span><b className="text-ink">Privacy:</b> you see what the customer wrote to you. Openers&apos; e-mails are masked; calls, contacts and recordings are not shown here.</span>
      </p>

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Stat label="Open" value={openAll} hint="Waiting for a first look" icon={Inbox} />
        <Stat label="In progress" value={progressAll} icon={MessageSquareReply} />
      </div>

      <form action="/app/admin/support" className="mb-5 flex flex-wrap items-end gap-3">
        <label className="block text-sm"><span className="font-semibold">Status</span>
          <select name="status" defaultValue={status} className="input mt-1 h-9">
            <option value="all">All</option>
            {SUPPORT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        <label className="block text-sm"><span className="font-semibold">Category</span>
          <select name="category" defaultValue={category ?? ""} className="input mt-1 h-9">
            <option value="">All categories</option>
            {SUPPORT_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </label>
        <button type="submit" className="btn btn-sm">Apply</button>
        {(status !== "all" || category) && <Link href="/app/admin/support" className="btn btn-ghost btn-sm">Reset</Link>}
      </form>

      <Card flush>
        <div className="p-4 sm:p-5"><CardHeader title="Tickets" sub={`${total} ticket${total === 1 ? "" : "s"}`} icon={Inbox} /></div>
        {rows.length ? (
          <ul className="divide-y divide-line border-t border-line">
            {rows.map((t) => (
              <li key={t.id} className="grid grid-cols-1 gap-4 px-4 py-4 sm:px-5 xl:grid-cols-[minmax(0,1fr)_380px]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={STATUS_TONE[t.status as keyof typeof STATUS_TONE] ?? "grey"} dot>{statusLabel(t.status)}</Badge>
                    <Badge tone="sky">{categoryLabel(t.category)}</Badge>
                    <span className="text-xs text-muted">#{t.id} · {formatDateTime(t.createdAt, TZ)}</span>
                  </div>
                  <p className="mt-2 text-sm">
                    <Link href={`/app/admin/workspaces/${t.organization.id}`} className="font-medium text-primary hover:underline">{t.organization.name}</Link>
                    <span className="text-muted"> · {t.opener}</span>
                  </p>
                  <p className="mt-1.5 break-words font-semibold text-ink">{t.subject}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">{t.message}</p>
                  {t.pagePath && <p className="mt-1 text-xs text-muted">Page: <code className="break-all">{t.pagePath}</code></p>}
                  {t.repliedAt && <p className="mt-1 text-xs text-muted">Last reply {formatDateTime(t.repliedAt, TZ)}</p>}
                </div>
                <ActionForm action={replyToTicket} submit="Save" pendingText="Saving…">
                  <input type="hidden" name="id" value={t.id} />
                  <label className="block text-sm"><span className="font-semibold">Status</span>
                    <select name="status" defaultValue={t.status} className="input mt-1 h-9">
                      {SUPPORT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                    </select>
                  </label>
                  <label className="mt-3 block text-sm"><span className="font-semibold">Reply to the customer</span>
                    <textarea name="reply" defaultValue={t.adminReply ?? ""} rows={4} maxLength={SUPPORT_LIMITS.reply} placeholder="Visible on their Help & Support page" className="input mt-1" />
                  </label>
                </ActionForm>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-4 sm:p-5"><Empty>No tickets match these filters.</Empty></div>
        )}
        <Pager page={page} pages={pages} href={query} />
      </Card>
    </>
  );
}
