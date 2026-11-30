import type { Metadata } from "next";
import { Inbox, LifeBuoy, MessageSquareReply, ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { STATUS_TONE, SUPPORT_LIMITS, categoryLabel, cleanPagePath, statusLabel } from "@/lib/support";
import { formatDateTime } from "@/lib/util";
import { Badge, Card, CardHeader, Empty, PageTitle, Pager } from "../_components/ui";
import { SupportForm } from "./SupportForm";

export const metadata: Metadata = { title: "Help & Support" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;
const TZ = "Asia/Kolkata";

/**
 * Help & Support for every member of a workspace: open a ticket and follow the platform's replies.
 * Tickets are read only through the member's tenant client, so a workspace sees only its own tickets.
 */
export default async function SupportPage({ searchParams }: { searchParams: Promise<{ page?: string; from?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = Math.max(1, Math.min(10_000, Math.floor(Number(sp.page)) || 1));
  const from = cleanPagePath(sp.from) ?? "";

  const [total, rows] = await Promise.all([
    user.db.supportTicket.count(),
    user.db.supportTicket.findMany({
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: { id: true, userId: true, category: true, subject: true, message: true, pagePath: true, status: true, adminReply: true, repliedAt: true, createdAt: true },
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <PageTitle eyebrow="Account" title="Help & Support" sub="Something not working? Tell us and the platform team will reply on this page." />

      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader title="Open a ticket" icon={LifeBuoy} />
          <SupportForm defaultPath={from} />
        </Card>
        <Card>
          <CardHeader title="Good to know" icon={ShieldCheck} />
          <ul className="space-y-2.5 text-sm text-ink-2">
            <li>Everyone in your workspace can see your workspace&apos;s tickets and replies.</li>
            <li>Never send passwords, OTPs, API keys or card numbers in a ticket.</li>
            <li>One ticket per problem, please: up to {SUPPORT_LIMITS.perOrgPerDay} new tickets per workspace per day.</li>
          </ul>
        </Card>
      </div>

      <Card flush>
        <div className="p-4 sm:p-5"><CardHeader title="Your workspace's tickets" sub={total ? `${total} ticket${total === 1 ? "" : "s"}` : undefined} icon={Inbox} /></div>
        {rows.length ? (
          <ul className="divide-y divide-line border-t border-line">
            {rows.map((t) => (
              <li key={t.id} className="px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={STATUS_TONE[t.status as keyof typeof STATUS_TONE] ?? "grey"} dot>{statusLabel(t.status)}</Badge>
                  <Badge tone="sky">{categoryLabel(t.category)}</Badge>
                  <span className="text-xs text-muted">#{t.id} · {formatDateTime(t.createdAt, TZ)}{t.userId === user.id ? " · opened by you" : ""}</span>
                </div>
                <p className="mt-2 break-words font-semibold text-ink">{t.subject}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">{t.message}</p>
                {t.pagePath && <p className="mt-1 text-xs text-muted">Page: <code className="break-all">{t.pagePath}</code></p>}
                {t.adminReply ? (
                  <div className="soft mt-3 rounded-xl px-4 py-3">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-primary"><MessageSquareReply size={14} /> Reply from support{t.repliedAt ? ` · ${formatDateTime(t.repliedAt, TZ)}` : ""}</p>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-ink">{t.adminReply}</p>
                  </div>
                ) : t.status !== "resolved" ? (
                  <p className="mt-2 text-xs text-muted">Waiting for a reply from support.</p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-4 sm:p-5"><Empty>No tickets yet. If something is not working, open one above.</Empty></div>
        )}
        <Pager page={page} pages={pages} href={(p) => `/app/support?page=${p}`} />
      </Card>
    </>
  );
}
