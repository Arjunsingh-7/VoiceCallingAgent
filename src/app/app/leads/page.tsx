import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import type { Prisma } from "@prisma/client";
import { Target } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { LEAD_STATUSES, LEAD_STATUS_LABEL, type LeadStatus } from "@/lib/intel/types";
import { getSettings } from "@/lib/settings";
import { dueIn, formatDateTime } from "@/lib/util";
import { Avatar, Badge, Card, Empty, PageTitle, Pager, StatusBadge } from "../_components/ui";
import { LEAD_TONE } from "../crm/lead-tone";

export const metadata: Metadata = { title: "Leads" };

const PAGE = 25;
/** Candidates are computed in memory (latest analysis per contact); this keeps one request fast. */
const SCAN = 2000;

type Reason = { points?: number; reason?: string };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ q?: string; leadStatus?: string; agent?: string; sort?: string; page?: string }> }) {
  const user = await requireUser();
  const db = user.db;
  const s = await getSettings(user.orgId);
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const leadStatus = (LEAD_STATUSES as readonly string[]).includes(sp.leadStatus ?? "") ? (sp.leadStatus as LeadStatus) : undefined;
  const agents = await db.agent.findMany({ select: { id: true, name: true }, orderBy: [{ isDefault: "desc" }, { id: "asc" }] });
  const agentId = agents.find((a) => a.id === Number(sp.agent))?.id;
  const sort = sp.sort === "recent" ? "recent" : "score";
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const digits = q.replace(/\D/g, "");

  // A lead = a contact the AI has analysed, or one the team marked interested / booked / won.
  const where: Prisma.ContactWhereInput = {
    AND: [
      { OR: [{ status: { in: ["INTERESTED", "APPOINTMENT", "WON"] } }, { calls: { some: { isTest: false, analysis: { isNot: null } } } }] },
      ...(q
        ? [{ OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] }]
        : []),
    ],
  };
  const contacts = await db.contact.findMany({
    where,
    take: SCAN,
    orderBy: { updatedAt: "desc" },
    include: {
      calls: {
        where: { isTest: false },
        orderBy: { startedAt: "desc" },
        take: 5,
        select: { id: true, startedAt: true, agentId: true, agent: { select: { name: true } }, analysis: { select: { leadStatus: true, leadScore: true, scoreReasons: true, nextAction: true } } },
      },
      tasks: { where: { status: { not: "DONE" } }, orderBy: { dueAt: "asc" }, take: 1, select: { dueAt: true, title: true } },
    },
  });

  const rows = contacts
    .map((c) => {
      const analysed = c.calls.find((x) => x.analysis?.leadStatus);
      const last = c.calls[0];
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        contactStatus: c.status,
        leadStatus: (analysed?.analysis?.leadStatus ?? null) as LeadStatus | null,
        score: analysed?.analysis?.leadScore ?? null,
        reasons: (Array.isArray(analysed?.analysis?.scoreReasons) ? analysed!.analysis!.scoreReasons : []) as Reason[],
        nextAction: analysed?.analysis?.nextAction ?? null,
        lastCall: last?.startedAt ?? null,
        lastCallId: last?.id ?? null,
        agentId: last?.agentId ?? c.agentId ?? null,
        agentName: last?.agent?.name ?? agents.find((a) => a.id === c.agentId)?.name ?? null,
        followUp: c.tasks[0] ?? null,
      };
    })
    .filter((r) => (!leadStatus || r.leadStatus === leadStatus) && (!agentId || r.agentId === agentId))
    .sort((a, b) =>
      sort === "recent"
        ? (b.lastCall?.getTime() ?? 0) - (a.lastCall?.getTime() ?? 0)
        : (b.score ?? -1) - (a.score ?? -1) || (b.lastCall?.getTime() ?? 0) - (a.lastCall?.getTime() ?? 0),
    );
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const now = new Date();

  const link = (p: Partial<{ q: string; leadStatus: string; agent: number; sort: string; page: number }>) => {
    const u = new URLSearchParams();
    const m = { q, leadStatus, agent: agentId, sort, page, ...p };
    if (m.q) u.set("q", m.q);
    if (m.leadStatus) u.set("leadStatus", m.leadStatus);
    if (m.agent) u.set("agent", String(m.agent));
    if (m.sort && m.sort !== "score") u.set("sort", m.sort);
    if (m.page && m.page > 1) u.set("page", String(m.page));
    return `/app/leads${u.size ? `?${u}` : ""}`;
  };
  const chip = (on: boolean) => `whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold ring-1 transition-colors ${on ? "bg-primary text-on-primary ring-primary" : "bg-card text-ink-2 ring-line hover:ring-ink/25"}`;

  return (
    <>
      <PageTitle eyebrow="CRM" title="Leads" sub="Customers the AI has qualified, or the team marked interested — highest score first. Scores explain themselves." />

      <Card className="mb-4">
        <form action="/app/leads" className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_10rem_auto] sm:items-end">
          <label className="block">
            <span className="text-xs font-medium text-muted">Search</span>
            <input name="q" defaultValue={q} placeholder="Name, phone or email" className="input mt-1 h-10" />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">Agent</span>
            <select name="agent" defaultValue={agentId ? String(agentId) : ""} className="input mt-1 h-10">
              <option value="">All agents</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">Sort by</span>
            <select name="sort" defaultValue={sort} className="input mt-1 h-10">
              <option value="score">Lead score</option>
              <option value="recent">Last call</option>
            </select>
          </label>
          {leadStatus && <input type="hidden" name="leadStatus" value={leadStatus} />}
          <button className="btn h-10">Apply</button>
        </form>
        <div className="scroll-thin -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
          <Link href={link({ leadStatus: "", page: 1 })} className={chip(!leadStatus)}>All</Link>
          {LEAD_STATUSES.map((l) => <Link key={l} href={link({ leadStatus: l, page: 1 })} className={chip(leadStatus === l)}>{LEAD_STATUS_LABEL[l]}</Link>)}
        </div>
      </Card>

      <Card flush className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><Target size={16} className="text-primary" /> {rows.length} lead{rows.length === 1 ? "" : "s"}</p>
          {contacts.length >= SCAN && <p className="text-xs text-muted">Showing the {SCAN} most recently updated contacts — narrow with search.</p>}
        </div>
        {shown.length ? (
          <div className="scroll-thin overflow-x-auto">
            <table className="table min-w-[860px]">
              <thead>
                <tr><th>Customer</th><th>Lead status</th><th>Score</th><th>Last call</th><th>Agent</th><th>Next action</th><th>Follow-up</th></tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/app/contacts/${r.id}`} className="flex items-center gap-3">
                        <Avatar name={r.name ?? r.phone} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-ink">{r.name || "—"}</span>
                          <span className="block text-xs text-muted">{r.phone}</span>
                        </span>
                      </Link>
                    </td>
                    <td>{r.leadStatus ? <Badge tone={LEAD_TONE[r.leadStatus]} dot>{LEAD_STATUS_LABEL[r.leadStatus]}</Badge> : <StatusBadge status={r.contactStatus} />}</td>
                    <td>
                      {r.score !== null ? (
                        <details className="group">
                          <summary className="flex cursor-pointer items-center gap-2" title="Why this score">
                            <span className="digits text-base">{r.score}</span>
                            <span className="h-1.5 w-14 overflow-hidden rounded-full bg-subtle"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, r.score))}%` }} /></span>
                          </summary>
                          {r.reasons.length ? (
                            <ul className="mt-2 space-y-0.5 text-xs text-muted">
                              {r.reasons.slice(0, 6).map((x, i) => (
                                <li key={i}><span className={(x.points ?? 0) >= 0 ? "text-connected" : "text-failed"}>{(x.points ?? 0) >= 0 ? "+" : ""}{x.points ?? 0}</span> {x.reason}</li>
                              ))}
                            </ul>
                          ) : <p className="mt-2 text-xs text-muted">No scoring reasons recorded.</p>}
                        </details>
                      ) : <span className="text-muted">—</span>}
                    </td>
                    <td className="whitespace-nowrap text-sm">
                      {r.lastCall && r.lastCallId ? <Link href={`/app/calls/${r.lastCallId}`} className="hover:text-primary">{formatDateTime(r.lastCall, s.timezone)}</Link> : <span className="text-muted">—</span>}
                    </td>
                    <td className="max-w-40 truncate text-sm text-ink-2">{r.agentName ?? "—"}</td>
                    <td className="max-w-64 text-sm text-ink-2"><span className="line-clamp-2">{r.nextAction ?? "—"}</span></td>
                    <td className="whitespace-nowrap text-sm">
                      {r.followUp ? (
                        <span title={r.followUp.title} className={r.followUp.dueAt < now ? "text-failed" : "text-ink-2"}>{dueIn(r.followUp.dueAt, now).text}</span>
                      ) : <span className="text-muted">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4"><Empty>{q || leadStatus || agentId ? "No leads match these filters." : "No leads yet. After calls, the AI qualifies callers here — or mark a contact Interested."}</Empty></div>
        )}
        <Pager page={page} pages={pages} href={(p) => link({ page: p })} />
      </Card>
    </>
  );
}
