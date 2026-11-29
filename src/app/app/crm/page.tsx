import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { AlarmClock, CalendarCheck, Copy, Gauge, History, ShieldCheck, Sparkles, Tags, UserPlus, Users } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { LEAD_STATUSES, LEAD_STATUS_LABEL, type LeadStatus } from "@/lib/intel/types";
import { getSettings } from "@/lib/settings";
import { formatDateTime, timeAgo } from "@/lib/util";
import { Badge, CONTACT_STATUS, Card, CardHeader, DIRECTION, Empty, OutcomeBadge, PageTitle, Stat } from "../_components/ui";
import { LEAD_TONE } from "./lead-tone";

export const metadata: Metadata = { title: "CRM" };

/** Pipeline order: where every contact stands today. */
const STAGES = ["NEW", "CONTACTED", "INTERESTED", "APPOINTMENT", "WON", "LOST", "DNC"] as const;
const STAGE_BAR: Record<string, string> = {
  NEW: "bg-muted/60", CONTACTED: "bg-inbound", INTERESTED: "bg-violet-700", APPOINTMENT: "bg-primary", WON: "bg-connected", LOST: "bg-line", DNC: "bg-failed",
};

type Event = { at: Date; kind: "call" | "task" | "appointment"; title: string; detail: string; href: string; badge?: React.ReactNode };

export default async function CrmPage() {
  const user = await requireUser();
  const db = user.db;
  const s = await getSettings(user.orgId);
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);

  const [total, newThisWeek, withConsent, openTasks, upcoming, byStatus, analyses, calls, tasks, appts, dupEmails, tagRows] = await Promise.all([
    db.contact.count(),
    db.contact.count({ where: { createdAt: { gte: weekAgo } } }),
    db.contact.count({ where: { consentAt: { not: null } } }),
    db.task.count({ where: { status: { not: "DONE" } } }),
    db.appointment.count({ where: { status: "BOOKED", startsAt: { gte: now } } }),
    db.contact.groupBy({ by: ["status"], _count: true }),
    // Latest analysis per contact (newest first; the first one seen per contact wins).
    db.callAnalysis.findMany({
      where: { leadStatus: { not: null }, call: { contactId: { not: null }, isTest: false } },
      orderBy: { createdAt: "desc" },
      take: 5000,
      select: { leadStatus: true, call: { select: { contactId: true } } },
    }),
    db.call.findMany({ where: { isTest: false, contactId: { not: null } }, orderBy: { startedAt: "desc" }, take: 8, include: { contact: { select: { id: true, name: true, phone: true } } } }),
    db.task.findMany({ where: { contactId: { not: null } }, orderBy: { dueAt: "desc" }, take: 5, include: { contact: { select: { id: true, name: true, phone: true } } } }),
    db.appointment.findMany({ where: { contactId: { not: null } }, orderBy: { createdAt: "desc" }, take: 5, include: { contact: { select: { id: true, name: true, phone: true } } } }),
    db.contact.groupBy({ by: ["email"], where: { email: { not: null } }, _count: { _all: true }, having: { email: { _count: { gt: 1 } } } }),
    db.contact.findMany({ where: { NOT: { tags: { isEmpty: true } } }, select: { tags: true }, take: 5000 }),
  ]);

  const latest = new Map<number, string>();
  for (const a of analyses) {
    const cid = a.call.contactId;
    if (cid && !latest.has(cid)) latest.set(cid, a.leadStatus!);
  }
  const leadCounts = Object.fromEntries(LEAD_STATUSES.map((l) => [l, 0])) as Record<LeadStatus, number>;
  for (const v of latest.values()) if (v in leadCounts) leadCounts[v as LeadStatus]++;
  const qualified = leadCounts.hot + leadCounts.qualified;
  const stageCount = (k: string) => byStatus.find((b) => b.status === k)?._count ?? 0;
  const stageTotal = Math.max(1, STAGES.reduce((n, k) => n + stageCount(k), 0));
  const dupCount = dupEmails.reduce((n, d) => n + d._count._all, 0);

  const tagCounts = new Map<string, number>();
  for (const r of tagRows) for (const t of r.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);

  const who = (c: { name: string | null; phone: string } | null) => c?.name || c?.phone || "Unknown contact";
  const events: Event[] = [
    ...calls.map((c) => ({
      at: c.startedAt, kind: "call" as const, title: `${DIRECTION[c.direction]} call · ${who(c.contact)}`,
      detail: c.summary?.slice(0, 120) || (c.endedAt ? "Call finished" : "Call in progress"), href: `/app/calls/${c.id}`,
      badge: <OutcomeBadge outcome={c.outcome} status={c.status} />,
    })),
    ...tasks.map((t) => ({
      at: t.dueAt, kind: "task" as const, title: `${t.type === "CALLBACK" ? "Callback" : "Follow-up"} · ${who(t.contact)}`,
      detail: t.title, href: `/app/contacts/${t.contactId}`, badge: <Badge tone={t.status === "DONE" ? "green" : "amber"}>{t.status === "DONE" ? "done" : "open"}</Badge>,
    })),
    ...appts.map((a) => ({
      at: a.createdAt, kind: "appointment" as const, title: `Appointment · ${who(a.contact)}`,
      detail: `${a.label} — ${formatDateTime(a.startsAt, s.timezone)}`, href: `/app/contacts/${a.contactId}`,
      badge: <Badge tone={a.status === "BOOKED" ? "emerald" : a.status === "DONE" ? "green" : "grey"}>{a.status.toLowerCase()}</Badge>,
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 12);
  const KIND_ICON = { call: History, task: AlarmClock, appointment: CalendarCheck } as const;

  return (
    <>
      <PageTitle eyebrow="CRM" title="CRM overview" sub="One profile per customer: every call, answer, follow-up and appointment in one place.">
        <Link href="/app/contacts" className="btn btn-ghost btn-sm"><Users size={15} /> All contacts</Link>
        <Link href="/app/leads" className="btn btn-sm"><Sparkles size={15} /> Leads</Link>
      </PageTitle>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <Stat label="Total contacts" value={total} icon={Users} />
        <Stat label="New this week" value={newThisWeek} icon={UserPlus} />
        <Stat label="With calling consent" value={withConsent} hint={total ? `${Math.round((withConsent / total) * 100)}% of contacts` : undefined} icon={ShieldCheck} />
        <Stat label="Open follow-ups" value={openTasks} icon={AlarmClock} />
        <Stat label="Upcoming appointments" value={upcoming} icon={CalendarCheck} />
        <Stat label="Qualified leads" value={qualified} hint="Hot + qualified (latest call)" icon={Gauge} />
      </div>

      <Card className="mt-4">
        <CardHeader title="Pipeline" sub="Contacts by stage — select a stage to see them" icon={Gauge} />
        {total ? (
          <>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-subtle" aria-hidden>
              {STAGES.map((k) => {
                const n = stageCount(k);
                return n ? <span key={k} className={STAGE_BAR[k]} style={{ width: `${(n / stageTotal) * 100}%` }} /> : null;
              })}
            </div>
            <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
              {STAGES.map((k) => (
                <li key={k}>
                  <Link href={`/app/contacts?status=${k}`} className="block rounded-lg border border-line bg-card-2 px-3 py-2.5 transition-colors hover:border-ink/25">
                    <span className="flex items-center gap-2 text-xs text-muted"><span className={`h-2 w-2 rounded-full ${STAGE_BAR[k]}`} />{CONTACT_STATUS[k]?.label ?? k}</span>
                    <span className="digits mt-1 block text-xl">{stageCount(k)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <Empty>No contacts yet. Add or import them on the Contacts page — callers are added automatically.</Empty>
        )}
      </Card>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Recent interactions" sub="Calls, follow-ups and appointments across all customers" icon={History} />
          {events.length ? (
            <ol className="relative space-y-1 border-l border-line pl-4">
              {events.map((e, i) => {
                const Icon = KIND_ICON[e.kind];
                return (
                  <li key={`${e.kind}-${i}`} className="relative">
                    <span className="absolute -left-[1.4rem] top-3 grid h-5 w-5 place-items-center rounded-full border border-line bg-card text-muted"><Icon size={11} /></span>
                    <Link href={e.href} className="flex flex-wrap items-start justify-between gap-2 rounded-lg px-2 py-2 hover:bg-card-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{e.title}</span>
                        <span className="block truncate text-xs text-muted">{e.detail}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        {e.badge}
                        <span className="text-xs text-muted">{timeAgo(e.at, now, s.timezone)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          ) : (
            <Empty>Nothing yet. Interactions appear here as soon as calls happen.</Empty>
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Lead status" sub="Latest AI qualification per customer" icon={Sparkles} />
            {latest.size ? (
              <ul className="space-y-2">
                {LEAD_STATUSES.map((l) => (
                  <li key={l}>
                    <Link href={`/app/leads?leadStatus=${l}`} className="flex items-center gap-3 rounded-lg px-1 py-1 hover:bg-card-2">
                      <span className="w-32 shrink-0"><Badge tone={LEAD_TONE[l]} dot>{LEAD_STATUS_LABEL[l]}</Badge></span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-subtle">
                        <span className="block h-full rounded-full bg-primary/70" style={{ width: `${(leadCounts[l] / latest.size) * 100}%` }} />
                      </span>
                      <span className="digits w-8 text-right text-sm">{leadCounts[l]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No qualified calls yet. Assign a questionnaire to an agent to score leads automatically.</Empty>
            )}
          </Card>

          <Card>
            <CardHeader title="Data quality" icon={Copy} />
            {dupEmails.length ? (
              <p className="text-sm text-ink-2">
                <Badge tone="amber">{dupCount} contacts</Badge> share {dupEmails.length} email address{dupEmails.length === 1 ? "" : "es"}. Phone numbers are always unique;
                check these on the Contacts page and merge by hand if they are the same person.
              </p>
            ) : (
              <p className="text-sm text-muted">No duplicate emails. Every phone number already maps to exactly one customer profile.</p>
            )}
          </Card>

          <Card>
            <CardHeader title="Top tags" icon={Tags} />
            {topTags.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {topTags.map(([t, n]) => (
                  <li key={t}>
                    <Link href={`/app/contacts?q=${encodeURIComponent(t)}`} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-card-2 px-2 py-1 text-xs text-ink-2 hover:border-ink/25">
                      #{t} <span className="text-muted">{n}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No tags yet. Add tags on contacts or in a CSV import to group them.</p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
