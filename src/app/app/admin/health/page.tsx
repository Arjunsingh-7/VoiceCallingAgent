import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { Activity, Bot, Phone, PlugZap, ShieldCheck, Siren, Webhook } from "lucide-react";
import { healthOverview } from "@/lib/admin/health";
import { OPS_AREAS, healthRange, opsArea } from "@/lib/admin/privacy";
import { requirePlatformAdmin } from "@/lib/auth/platform";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/util";
import { Badge, Card, CardHeader, Empty, PageTitle, Stat } from "../../_components/ui";

export const metadata: Metadata = { title: "Support & Health" };
export const dynamic = "force-dynamic";

const TZ = "Asia/Kolkata";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

/**
 * Platform-wide backend faults for support. Faults only: no conversations, contacts, recordings, caller
 * numbers, extracted answers or automation payloads are read on this page.
 */
export default async function HealthPage({ searchParams }: { searchParams: Promise<{ range?: string; area?: string; org?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const range = healthRange(sp.range);
  const area = opsArea(sp.area);
  const orgNum = Number(sp.org);
  const orgId = Number.isSafeInteger(orgNum) && orgNum > 0 ? orgNum : null;
  const [d, orgs] = await Promise.all([
    healthOverview({ range, area, orgId }),
    prisma.organization.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true }, take: 500 }),
  ]);
  const orgLink = (id: number | null, label: string) => (id ? <Link href={`/app/admin/workspaces/${id}`} className="font-medium text-primary hover:underline">{label}</Link> : <span className="font-medium">{label}</span>);

  return (
    <>
      <PageTitle eyebrow="Platform" title="Support & Health" sub={`Backend faults since ${formatDateTime(d.since, TZ)} — find what broke and where, then fix it from the workspace page.`} />
      <p className="mb-4 flex items-start gap-2 rounded-xl border border-line bg-card px-4 py-3 text-sm text-ink-2">
        <ShieldCheck size={17} className="mt-0.5 shrink-0 text-primary" />
        <span><b className="text-ink">Privacy:</b> you see faults only — no customer conversations, contacts or recordings. Error text is scrubbed of phone numbers, e-mails, links and keys.</span>
      </p>

      <form action="/app/admin/health" className="mb-5 flex flex-wrap items-end gap-3">
        <label className="block text-sm"><span className="font-semibold">Period</span>
          <select name="range" defaultValue={range} className="input mt-1 h-9">
            <option value="24h">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
          </select>
        </label>
        <label className="block text-sm"><span className="font-semibold">Area</span>
          <select name="area" defaultValue={area ?? ""} className="input mt-1 h-9">
            <option value="">All areas</option>
            {OPS_AREAS.map((a) => <option key={a} value={a}>{a.replace("_", " ")}</option>)}
          </select>
        </label>
        <label className="block text-sm"><span className="font-semibold">Workspace</span>
          <select name="org" defaultValue={orgId ? String(orgId) : ""} className="input mt-1 h-9 max-w-[16rem]">
            <option value="">All workspaces</option>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <button type="submit" className="btn btn-sm">Apply</button>
        {(area || orgId || range !== "7d") && <Link href="/app/admin/health" className="btn btn-ghost btn-sm">Reset</Link>}
      </form>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Faults logged" value={d.totalFaults} hint={d.platformFaults ? `${d.platformFaults} not tied to a workspace` : undefined} icon={Siren} />
        <Stat label="Workspaces affected" value={d.workspaces.length} icon={Activity} />
        <Stat label="Failing deliveries" value={d.integrations.length} hint="Webhooks / Sheets with a recent failure" icon={Webhook} />
        <Stat label="Setup problems" value={d.numbers.length + d.idleAgents.length} hint={`${d.numbers.length} numbers · ${d.idleAgents.length} agents not activated`} icon={PlugZap} />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <Card>
          <CardHeader title="By area" />
          {d.areas.length ? (
            <ul className="space-y-1.5 text-sm">
              {d.areas.map((a) => (
                <li key={a.area} className="flex items-center justify-between">
                  <Link href={`/app/admin/health?${new URLSearchParams({ range, area: a.area, ...(orgId ? { org: String(orgId) } : {}) })}`} className="text-primary hover:underline">{a.area.replace("_", " ")}</Link>
                  <span className="digits">{a.count}</span>
                </li>
              ))}
            </ul>
          ) : <Empty>No faults.</Empty>}
        </Card>

        <Card flush>
          <div className="p-4 sm:p-5"><CardHeader title="By workspace" sub="Calls and failures in the period; failed deliveries, analyses and exports" /></div>
          {d.workspaces.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-y border-line text-left text-xs uppercase tracking-wider text-muted">
                    <th className="px-4 py-2.5 font-semibold">Workspace</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Faults</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Failed calls</th>
                    <th className="px-4 py-2.5 font-semibold">Top ended reasons</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Deliveries</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Analysis / export</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Idle agents</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {d.workspaces.map((w) => (
                    <tr key={w.orgId}>
                      <td className="px-4 py-2.5">{orgLink(w.orgId, w.name)}</td>
                      <td className="digits px-4 py-2.5 text-right">{w.faults}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right"><span className="digits">{w.failed}</span> <span className="text-xs text-muted">/ {w.calls} ({pct(w.failed, w.calls)})</span></td>
                      <td className="max-w-[16rem] px-4 py-2.5 text-xs text-ink-2">{w.reasons.slice(0, 3).map((r) => `${r.reason} ×${r.count}`).join(", ") || "—"}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">{w.deliveryFailed ? <Badge tone="red">{w.deliveryFailed} failed</Badge> : null} {w.deliveryRetrying ? <Badge tone="amber">{w.deliveryRetrying} retrying</Badge> : null}{!w.deliveryFailed && !w.deliveryRetrying && "—"}</td>
                      <td className="digits px-4 py-2.5 text-right">{w.analysisFailed} / {w.exportFailed}</td>
                      <td className="digits px-4 py-2.5 text-right">{w.idleAgents}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="px-4 pb-4"><Empty>Nothing to look at — every workspace is healthy.</Empty></div>}
        </Card>
      </div>

      <Card flush className="mt-5">
        <div className="p-4 sm:p-5"><CardHeader title="Latest faults" sub="Newest first. Call # is for cross-checking at the provider; the conversation is not shown." icon={Siren} /></div>
        {d.latest.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-y border-line text-left text-xs uppercase tracking-wider text-muted">
                  <th className="px-4 py-2.5 font-semibold">When</th>
                  <th className="px-4 py-2.5 font-semibold">Workspace</th>
                  <th className="px-4 py-2.5 font-semibold">Area</th>
                  <th className="px-4 py-2.5 font-semibold">Message</th>
                  <th className="px-4 py-2.5 font-semibold">Call</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {d.latest.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 text-muted">{formatDateTime(e.createdAt, TZ)}</td>
                    <td className="px-4 py-2.5">{orgLink(e.organizationId, e.orgName)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5"><Badge tone={e.level === "warn" ? "amber" : "red"}>{e.area.replace("_", " ")}</Badge></td>
                    <td className="max-w-[28rem] px-4 py-2.5 text-ink-2"><span className="line-clamp-2 break-words">{e.message}</span></td>
                    <td className="digits px-4 py-2.5 text-muted">{e.callId ? `#${e.callId}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="px-4 pb-4"><Empty>No faults in this period.</Empty></div>}
      </Card>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Delivery failures" sub="Webhooks, n8n and Google Sheets that failed recently (status and error line only)" icon={Webhook} />
          {d.integrations.length ? (
            <ul className="divide-y divide-line text-sm">
              {d.integrations.map((i) => (
                <li key={i.id} className="py-2.5">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span>{orgLink(i.organizationId, i.orgName)} <span className="text-muted">· {i.type} · {i.name}</span></span>
                    <span className="text-xs text-muted">{i.lastFailureAt ? formatDateTime(i.lastFailureAt, TZ) : ""}</span>
                  </span>
                  {i.lastError && <span className="mt-0.5 block break-words text-xs text-failed">{i.lastError}</span>}
                </li>
              ))}
            </ul>
          ) : <Empty>No delivery failures.</Empty>}
        </Card>

        <Card>
          <CardHeader title="Voice provider states" sub="Resting after credits / auth / outage errors, or failed recently" icon={Activity} />
          {d.resting.length ? (
            <ul className="divide-y divide-line text-sm">
              {d.resting.map((p) => (
                <li key={`${p.organizationId}-${p.provider}`} className="py-2.5">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span>{orgLink(p.organizationId, p.orgName)} <span className="text-muted">· {p.provider}</span></span>
                    <span className="flex items-center gap-2">
                      {p.resting ? <Badge tone="red" dot>Resting until {formatDateTime(p.cooldownUntil!, TZ)}</Badge> : <Badge tone="amber">Recent error</Badge>}
                      {p.lastErrorKind && <Badge>{p.lastErrorKind}</Badge>}
                    </span>
                  </span>
                  {p.lastError && <span className="mt-0.5 block break-words text-xs text-failed">{p.lastError}</span>}
                </li>
              ))}
            </ul>
          ) : <Empty>No provider is resting.</Empty>}
        </Card>

        <Card>
          <CardHeader title="Numbers with problems" sub="Numbers the platform assigned that are pending or failed" icon={Phone} />
          {d.numbers.length ? (
            <ul className="divide-y divide-line text-sm">
              {d.numbers.map((n) => (
                <li key={n.id} className="py-2.5">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span>{orgLink(n.organizationId, n.orgName)} <span className="text-muted">· {n.number ?? "free number"} · {n.provider}</span></span>
                    {n.status === "error" ? <Badge tone="red" dot>Error</Badge> : <Badge tone="amber" dot>{n.status}</Badge>}
                  </span>
                  {n.lastError && <span className="mt-0.5 block break-words text-xs text-failed">{n.lastError}</span>}
                </li>
              ))}
            </ul>
          ) : <Empty>Every number is active.</Empty>}
        </Card>

        <Card>
          <CardHeader title="Agents not activated" sub="Active agents without a live assistant — they cannot take calls" icon={Bot} />
          {d.idleAgents.length ? (
            <ul className="divide-y divide-line text-sm">
              {d.idleAgents.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-2.5">
                  <span>{orgLink(a.organizationId, a.orgName)} <span className="text-muted">· {a.name}</span></span>
                  <Link href={`/app/admin/workspaces/${a.organizationId}`} className="btn btn-ghost btn-sm">Activate</Link>
                </li>
              ))}
            </ul>
          ) : <Empty>Every active agent is live.</Empty>}
        </Card>
      </div>
    </>
  );
}
