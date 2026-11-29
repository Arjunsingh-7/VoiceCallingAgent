import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { Search } from "lucide-react";
import { listWorkspaces } from "@/lib/admin/queries";
import { requirePlatformAdmin } from "@/lib/auth/platform";
import { formatPaise } from "@/lib/wallet-math";
import { Badge, Card, Empty, PageTitle, Pager } from "../../_components/ui";

export const metadata: Metadata = { title: "Workspaces" };
export const dynamic = "force-dynamic";

/** Every customer workspace with its wallet, rate and this month's usage. */
export default async function WorkspacesPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));
  const d = await listWorkspaces(q, page);

  return (
    <>
      <PageTitle eyebrow="Platform" title="Workspaces" sub={`${d.count} workspace${d.count === 1 ? "" : "s"}. Default rate ${formatPaise(d.defaultRatePaise)}/min.`} />
      <form className="relative mb-4 max-w-md" action="/app/admin/workspaces">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input name="q" defaultValue={q} placeholder="Search by workspace or owner email…" aria-label="Search workspaces" className="input h-10 pl-9" />
      </form>
      <Card flush>
        {d.rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-muted">
                  <th className="px-4 py-3 font-semibold">Workspace</th>
                  <th className="px-4 py-3 font-semibold">Owner</th>
                  <th className="px-4 py-3 font-semibold">Created</th>
                  <th className="px-4 py-3 text-right font-semibold">Balance</th>
                  <th className="px-4 py-3 text-right font-semibold">Rate / min</th>
                  <th className="px-4 py-3 text-right font-semibold">Min this month</th>
                  <th className="px-4 py-3 text-right font-semibold">Spend this month</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {d.rows.map((r) => (
                  <tr key={r.id} className="hover:bg-card-2">
                    <td className="px-4 py-3">
                      <Link href={`/app/admin/workspaces/${r.id}`} className="font-semibold text-primary hover:underline">{r.name}</Link>
                      {r.platform && <span className="ml-2"><Badge tone="violet">Platform</Badge></span>}
                    </td>
                    <td className="max-w-[14rem] truncate px-4 py-3 text-ink-2">{r.owner ?? "—"}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{r.createdAt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}</td>
                    <td className={`digits whitespace-nowrap px-4 py-3 text-right ${r.balancePaise <= 0 && !r.platform ? "text-failed" : ""}`}>{r.platform ? "—" : formatPaise(r.balancePaise)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{r.ratePaise === null ? <span className="text-muted">default</span> : formatPaise(r.ratePaise)}</td>
                    <td className="digits px-4 py-3 text-right">{r.minutesMonth.toLocaleString("en-IN")}</td>
                    <td className="digits whitespace-nowrap px-4 py-3 text-right">{formatPaise(r.spendMonthPaise)}</td>
                    <td className="px-4 py-3">{r.active ? <Badge tone="green" dot>Active</Badge> : <Badge tone="red" dot>Suspended</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4"><Empty>{q ? "No workspace matches that search." : "No workspaces yet."}</Empty></div>
        )}
        <Pager page={page} pages={d.pages} href={(p) => `/app/admin/workspaces?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`} />
      </Card>
    </>
  );
}
