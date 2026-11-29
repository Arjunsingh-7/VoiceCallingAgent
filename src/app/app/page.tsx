import Link from "@/components/PortalLink";
import { Activity, ArrowRight, ArrowUpRight, Bot, Clock, Megaphone, PhoneCall, Rocket, Target, TrendingDown, TrendingUp } from "lucide-react";
import { redirect } from "next/navigation";
import { listAgents } from "@/lib/agents";
import { requireUser } from "@/lib/auth/guard";
import { isPlatformAdmin } from "@/lib/auth/platform";
import { formatPaise } from "@/lib/wallet-math";
import { orgEntitlement } from "@/lib/billing/entitlement";
import { prisma } from "@/lib/db";
import { dialerStatus } from "@/lib/dialer";
import { loadOrg, orgKeys } from "@/lib/org";
import { ADMINS, MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { cn, dayKey, duration, formatDateTime, startOfDay, timeAgo, usd } from "@/lib/util";
import { AutoRefresh } from "./_components/AutoRefresh";
import { Avatar, Badge, Card, CardHeader, DIRECTION, DIRECTION_TONE, Empty, LiveStatusBadge, OutcomeBadge } from "./_components/ui";
import { CallsActivityChart, type ActivityPoint } from "./DashboardCharts";
import { LiveTimer } from "./live/LiveTimer";

const RANGES = [
  { id: "1", label: "Today", days: 1 },
  { id: "7", label: "7 days", days: 7 },
  { id: "30", label: "30 days", days: 30 },
] as const;
const LIVE = ["queued", "ringing", "in-progress", "forwarding"];
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);

function greeting(tz: string) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: tz }).format(new Date()));
  return h >= 4 && h < 12 ? "Good morning" : h >= 12 && h < 17 ? "Good afternoon" : "Good evening";
}

/** KPI tile: label, big number, change vs the previous period. */
function Kpi({ label, value, unit, hint, change, icon: Icon, accent = false }: { label: string; value: string; unit?: string; hint: string; change: number | null; icon: typeof PhoneCall; accent?: boolean }) {
  const up = change !== null && change > 0;
  const down = change !== null && change < 0;
  return (
    <Card className="relative overflow-hidden">
      {accent && <span aria-hidden className="absolute inset-x-0 top-0 h-[2px] bg-primary" />}
      <div className="flex items-center justify-between gap-2">
        <p className="text-[0.8rem] font-medium text-muted">{label}</p>
        <Icon size={16} className={accent ? "text-primary" : "text-muted"} aria-hidden />
      </div>
      <p className="mt-3 flex items-baseline gap-1.5">
        <span className="digits text-[2.1rem] leading-none sm:text-[2.4rem]">{value}</span>
        {unit && <span className="text-sm font-medium text-muted">{unit}</span>}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[0.78rem]">
        {change !== null && (
          <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold", up ? "bg-connected/12 text-connected" : down ? "bg-failed/12 text-failed" : "bg-subtle text-muted")}>
            {up ? <TrendingUp size={12} /> : down ? <TrendingDown size={12} /> : null}
            {change > 0 ? "+" : ""}{change}%
          </span>
        )}
        <span className="text-muted">{hint}</span>
      </div>
    </Card>
  );
}

export default async function Overview({ searchParams }: { searchParams: Promise<{ denied?: string; welcome?: string; range?: string }> }) {
  const user = await requireUser();
  const db = user.db;
  const sp = await searchParams;
  const [s, maybeOrg, setupRow] = await Promise.all([
    getSettings(user.orgId),
    loadOrg(user.orgId),
    ADMINS.includes(user.role) ? prisma.organization.findUnique({ where: { id: user.orgId }, select: { setupDone: true } }) : Promise.resolve({ setupDone: true }),
  ]);
  const org = maybeOrg!;
  // A new workspace first chooses what its first agent does.
  if (!setupRow?.setupDone) redirect("/app/welcome");

  const range = RANGES.find((r) => r.id === sp.range) ?? RANGES[1];
  const now = new Date();
  const today = startOfDay(s.timezone, now);
  const from = new Date(today.getTime() - (range.days - 1) * 86_400_000);
  const prevFrom = new Date(from.getTime() - range.days * 86_400_000);
  const real = { isTest: false };
  const keys = (await orgKeys(org, s));

  const [calls, prevCalls, live, recent, agents, ent, setup, analyses, prevAnalyses, dialer] = await Promise.all([
    db.call.findMany({ where: { ...real, startedAt: { gte: from } }, select: { startedAt: true, answeredAt: true, direction: true, durationSec: true, outcome: true, agentId: true, endedReason: true, costCents: true, billedPaise: true } }),
    db.call.findMany({ where: { ...real, startedAt: { gte: prevFrom, lt: from } }, select: { answeredAt: true, durationSec: true, outcome: true } }),
    db.call.findMany({ where: { endedAt: null, status: { in: LIVE } }, orderBy: { startedAt: "desc" }, take: 6, include: { contact: { select: { name: true, phone: true } }, agent: { select: { name: true } } } }),
    db.call.findMany({ where: real, orderBy: { startedAt: "desc" }, take: 8, include: { contact: { select: { name: true, phone: true } }, agent: { select: { name: true } } } }),
    listAgents(org),
    orgEntitlement(user.orgId),
    Promise.all([db.knowledgeDocument.count(), db.contact.count(), db.call.findFirst({ select: { id: true } }), db.agent.count({ where: { active: true, vapiAssistantId: { not: null } } })]),
    db.callAnalysis.count({ where: { createdAt: { gte: from }, leadStatus: { in: ["hot", "qualified"] }, call: { isTest: false } } }),
    db.callAnalysis.count({ where: { createdAt: { gte: prevFrom, lt: from }, leadStatus: { in: ["hot", "qualified"] }, call: { isTest: false } } }),
    MANAGERS.includes(user.role) ? dialerStatus(org, now).catch(() => null) : Promise.resolve(null),
  ]);

  // KPIs (with change vs the previous period of the same length)
  const total = calls.length;
  const answered = calls.filter((c) => c.answeredAt).length;
  const prevAnswered = prevCalls.filter((c) => c.answeredAt).length;
  const minutes = Math.round(calls.reduce((a, c) => a + (c.durationSec ?? 0), 0) / 60);
  const prevMinutes = Math.round(prevCalls.reduce((a, c) => a + (c.durationSec ?? 0), 0) / 60);
  const converted = calls.filter((c) => c.outcome === "APPOINTMENT_BOOKED").length + analyses;
  const prevConverted = prevCalls.filter((c) => c.outcome === "APPOINTMENT_BOOKED").length + prevAnalyses;
  const change = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);
  const answerRate = pct(answered, total);
  const prevAnswerRate = pct(prevAnswered, prevCalls.length);
  const conversion = pct(converted, answered);
  const prevConversion = pct(prevConverted, prevAnswered);
  const inbound = calls.filter((c) => c.direction === "INBOUND").length;
  // The platform owner sees the provider's cost; a customer sees what its wallet was charged.
  const platform = await isPlatformAdmin(user);
  const spent = platform ? calls.reduce((a, c) => a + (c.costCents ?? 0), 0) : calls.reduce((a, c) => a + (c.billedPaise ?? 0), 0);

  // Activity series: per hour for "Today", per day otherwise (business time zone)
  let activity: ActivityPoint[];
  if (range.days === 1) {
    const hourOf = (d: Date) => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: s.timezone }).format(d)) % 24;
    activity = Array.from({ length: 24 }, (_, h) => {
      const list = calls.filter((c) => hourOf(c.startedAt) === h);
      return { label: `${String(h).padStart(2, "0")}:00`, inbound: list.filter((c) => c.direction === "INBOUND").length, outbound: list.filter((c) => c.direction === "OUTBOUND").length, answered: list.filter((c) => c.answeredAt).length };
    });
  } else {
    activity = Array.from({ length: range.days }, (_, i) => {
      const d = new Date(from.getTime() + i * 86_400_000 + 12 * 3_600_000);
      const key = dayKey(d, s.timezone);
      const list = calls.filter((c) => dayKey(c.startedAt, s.timezone) === key);
      return {
        label: new Intl.DateTimeFormat("en-GB", range.days <= 7 ? { weekday: "short", timeZone: s.timezone } : { day: "numeric", month: "short", timeZone: s.timezone }).format(d),
        inbound: list.filter((c) => c.direction === "INBOUND").length, outbound: list.filter((c) => c.direction === "OUTBOUND").length, answered: list.filter((c) => c.answeredAt).length,
      };
    });
  }

  // Agent and campaign (outbound) performance
  const byAgent = agents.map((a) => {
    const list = calls.filter((c) => c.agentId === a.id);
    const ans = list.filter((c) => c.answeredAt);
    const out = list.filter((c) => c.direction === "OUTBOUND");
    return {
      id: a.id, name: a.name, agentName: a.agentName, connected: Boolean(a.vapiAssistantId), calls: list.length, answerRate: pct(ans.length, list.length),
      avg: ans.length ? Math.round(ans.reduce((x, c) => x + (c.durationSec ?? 0), 0) / ans.length) : null,
      booked: list.filter((c) => c.outcome === "APPOINTMENT_BOOKED").length,
      out: out.length, outAnswered: out.filter((c) => c.answeredAt).length, outBooked: out.filter((c) => c.outcome === "APPOINTMENT_BOOKED").length,
    };
  }).sort((a, b) => b.calls - a.calls);
  const outbound = calls.filter((c) => c.direction === "OUTBOUND");
  const outAnswered = outbound.filter((c) => c.answeredAt).length;

  const [docCount, contactCount, anyCall, connected] = setup;
  const steps = [
    platform
      ? { done: Boolean(keys.vapiApiKey), label: "Save your Vapi key", href: "/app/connections" }
      : { done: ent.state !== "empty", label: "Recharge your wallet", href: "/app/billing" },
    { done: connected > 0, label: platform ? "Connect your agents" : "Activate your agents", href: "/app/agents" },
    { done: docCount > 1, label: "Upload your knowledge", href: "/app/knowledge" },
    { done: Boolean(anyCall), label: "Make a test call", href: "/app/test-call" },
    { done: contactCount > 0, label: "Add contacts", href: "/app/contacts" },
  ];
  const remaining = steps.filter((x) => !x.done).length;

  return (
    <>
      <AutoRefresh seconds={15} />

      {/* Header: greeting, date filter, trial state */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.8rem] text-muted">{greeting(s.timezone)}, {user.name.split(" ")[0]} · {new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: s.timezone }).format(now)}</p>
          <h1 className="mt-1 text-[1.6rem] font-semibold tracking-[-0.025em] sm:text-[1.85rem]">Operations overview</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ent.state === "trial" && ADMINS.includes(user.role) && (
            <Link href="/app/billing" className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-card px-3 text-[0.8rem] text-ink-2 hover:border-primary/40">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Trial · {ent.daysLeft} day{ent.daysLeft === 1 ? "" : "s"} left <span className="text-primary">See plans</span>
            </Link>
          )}
          <nav aria-label="Date range" className="inline-flex rounded-lg border border-line bg-card p-0.5">
            {RANGES.map((r) => (
              <Link key={r.id} href={`/app?range=${r.id}`} aria-current={r.id === range.id ? "true" : undefined}
                className={cn("rounded-md px-3 py-1.5 text-[0.8rem] font-medium transition-colors", r.id === range.id ? "bg-card-2 text-ink ring-1 ring-line" : "text-muted hover:text-ink")}>
                {r.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      {sp.denied && <p role="alert" className="mb-4 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm">That page is only for managers.</p>}

      {(sp.welcome || remaining > 0) && (
        <Card className="mb-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-semibold"><Rocket size={16} className="text-primary" /> {sp.welcome ? `Welcome, ${user.name.split(" ")[0]}! ` : ""}Get your agents live · {steps.length - remaining}/{steps.length}</p>
            <div className="h-1.5 w-40 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-primary" style={{ width: `${((steps.length - remaining) / steps.length) * 100}%` }} /></div>
          </div>
          <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {steps.map((st, i) => (
              <li key={st.label}>
                <Link href={st.href} className={cn("flex h-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[0.82rem] transition-colors", st.done ? "border-line text-muted line-through decoration-muted/50" : "border-line bg-card-2 text-ink hover:border-primary/40")}>
                  <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full text-[0.68rem] font-bold", st.done ? "bg-primary text-on-primary" : "bg-subtle text-ink-2 ring-1 ring-line")}>{st.done ? "✓" : i + 1}</span>
                  {st.label}
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi accent label="Total calls" value={String(total)} hint={`${inbound} in · ${total - inbound} out`} change={change(total, prevCalls.length)} icon={PhoneCall} />
        <Kpi label="Answer rate" value={answerRate === null ? "—" : String(answerRate)} unit={answerRate === null ? undefined : "%"} hint={`${answered} answered`} change={answerRate !== null && prevAnswerRate !== null ? answerRate - prevAnswerRate : null} icon={Activity} />
        <Kpi label="AI minutes" value={minutes.toLocaleString("en-IN")} unit="min" hint={spent ? (platform ? `${usd(spent)} provider cost` : `${formatPaise(spent)} billed`) : "Talk time handled by AI"} change={change(minutes, prevMinutes)} icon={Clock} />
        <Kpi label="Conversion rate" value={conversion === null ? "—" : String(conversion)} unit={conversion === null ? undefined : "%"} hint={`${converted} booked or qualified`} change={conversion !== null && prevConversion !== null ? conversion - prevConversion : null} icon={Target} />
      </div>

      {/* Activity + live monitor */}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <Card>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">Calls activity</h2>
              <p className="text-xs text-muted">{range.days === 1 ? "By hour, today" : `By day, last ${range.days} days`} · browser tests excluded</p>
            </div>
            <Link href="/app/analytics" className="inline-flex items-center gap-1 text-[0.8rem] font-medium text-muted hover:text-ink">Analytics <ArrowUpRight size={14} /></Link>
          </div>
          {total ? <CallsActivityChart data={activity} /> : <div className="grid h-[280px] place-items-center"><Empty>No calls in this period yet. They appear here as your agents take and place calls.</Empty></div>}
        </Card>

        <Card flush className="flex flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <span className={cn("h-2 w-2 rounded-full", live.length ? "animate-pulse bg-primary" : "bg-muted")} /> Live call monitor
            </h2>
            <span className="digits text-sm">{live.length}<span className="ml-1 text-xs font-medium text-muted">live</span></span>
          </div>
          {live.length ? (
            <ul className="flex-1 divide-y divide-line">
              {live.map((c) => (
                <li key={c.id}>
                  <Link href={`/app/intelligence/conversations/${c.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-card-2 sm:px-5">
                    <Avatar name={c.contact?.name ?? c.contact?.phone} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.85rem] font-semibold">{c.contact?.name || c.contact?.phone || (c.direction === "WEB" ? "Browser test" : "Unknown caller")}</span>
                      <span className="block truncate text-xs text-muted">{c.agent?.name ?? "Agent"} · {DIRECTION[c.direction]}</span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <LiveStatusBadge status={c.status} />
                      <LiveTimer since={(c.answeredAt ?? c.startedAt).toISOString()} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="grid flex-1 place-items-center px-5 py-10 text-center">
              <p className="text-sm text-muted">No calls on the line right now.<br />Live calls appear here within seconds.</p>
            </div>
          )}
          <Link href="/app/live" className="flex items-center justify-center gap-1 border-t border-line px-4 py-2.5 text-[0.8rem] font-medium text-muted hover:text-ink">Open live calls <ArrowRight size={13} /></Link>
        </Card>
      </div>

      {/* Agent + campaign performance */}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card flush>
          <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-5"><CardHeader title="Agent performance" sub={`${range.label === "Today" ? "Today" : `Last ${range.days} days`}`} icon={Bot} /></div>
          {byAgent.length ? (
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>Agent</th><th className="text-right">Calls</th><th className="text-right">Answered</th><th className="text-right">Avg length</th><th className="text-right">Booked</th></tr></thead>
                <tbody>
                  {byAgent.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <Link href={`/app/agents/${a.id}`} className="flex items-center gap-2">
                          <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", a.connected ? "bg-connected" : "bg-muted")} title={a.connected ? "Live" : "Not activated"} />
                          <span className="min-w-0"><span className="block truncate font-semibold">{a.name}</span><span className="block text-xs text-muted">{a.agentName}</span></span>
                        </Link>
                      </td>
                      <td className="digits text-right">{a.calls}</td>
                      <td className="text-right">
                        <span className="inline-flex items-center gap-2">
                          <span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-subtle sm:block"><span className="block h-full rounded-full bg-primary" style={{ width: `${a.answerRate ?? 0}%` }} /></span>
                          <span className="tabular-nums text-sm">{a.answerRate === null ? "—" : `${a.answerRate}%`}</span>
                        </span>
                      </td>
                      <td className="text-right text-sm tabular-nums text-ink-2">{a.avg === null ? "—" : duration(a.avg)}</td>
                      <td className="digits text-right">{a.booked}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="p-5"><Empty>No agents yet.</Empty></div>}
        </Card>

        <Card flush>
          <div className="flex items-start justify-between gap-2 px-4 pt-4 sm:px-5">
            <CardHeader title="Campaign performance" sub="Outbound calling by agent" icon={Megaphone} />
            {dialer && (
              <Badge tone={dialer.ready ? "emerald" : s.outboundEnabled ? "amber" : "grey"} dot>{dialer.ready ? "Dialer running" : s.outboundEnabled ? "Dialer waiting" : "Dialer off"}</Badge>
            )}
          </div>
          <div className="grid grid-cols-3 gap-px border-y border-line bg-line">
            {[
              ["Outbound calls", String(outbound.length)],
              ["Connect rate", outbound.length ? `${pct(outAnswered, outbound.length)}%` : "—"],
              ["Lines in use", dialer ? `${dialer.live}/${s.maxConcurrent}` : `—/${s.maxConcurrent}`],
            ].map(([k, v]) => (
              <div key={k} className="bg-card px-4 py-3 sm:px-5">
                <p className="text-xs text-muted">{k}</p>
                <p className="digits mt-1 text-xl">{v}</p>
              </div>
            ))}
          </div>
          {byAgent.some((a) => a.out) ? (
            <ul className="divide-y divide-line">
              {byAgent.filter((a) => a.out).map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{a.name}</span>
                  <span className="text-xs text-muted tabular-nums">{a.out} called · {a.outAnswered} answered · {a.outBooked} booked</span>
                  <span className="h-1.5 w-20 overflow-hidden rounded-full bg-subtle"><span className="block h-full rounded-full bg-outbound" style={{ width: `${pct(a.outAnswered, a.out) ?? 0}%` }} /></span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="px-4 py-6 text-center text-sm text-muted sm:px-5">
              No outbound calls in this period. {MANAGERS.includes(user.role) && <Link href="/app/campaigns" className="font-medium text-primary hover:underline">Start a campaign</Link>}
            </div>
          )}
          {dialer && dialer.reasons.length > 0 && <p className="border-t border-line px-4 py-2.5 text-xs text-muted sm:px-5">{dialer.reasons[0]}</p>}
        </Card>
      </div>

      {/* Recent calls */}
      <Card flush className="mt-4">
        <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-5">
          <CardHeader title="Recent calls" icon={PhoneCall} />
          <Link href="/app/calls" className="mb-4 inline-flex items-center gap-1 text-[0.8rem] font-medium text-muted hover:text-ink">Call history <ArrowUpRight size={14} /></Link>
        </div>
        {recent.length ? (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Customer</th><th>Direction</th><th className="hidden md:table-cell">Agent</th><th>Length</th><th>Result</th><th className="hidden sm:table-cell">When</th></tr></thead>
              <tbody>
                {recent.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/app/calls/${c.id}`} className="flex items-center gap-2.5">
                        <Avatar name={c.contact?.name ?? c.contact?.phone} />
                        <span className="min-w-0"><span className="block max-w-[12rem] truncate font-semibold">{c.contact?.name || c.contact?.phone || c.toNumber || c.fromNumber || "Unknown"}</span><span className="block text-xs text-muted">#{c.id}</span></span>
                      </Link>
                    </td>
                    <td><Badge tone={DIRECTION_TONE[c.direction] ?? "grey"}>{DIRECTION[c.direction]}</Badge></td>
                    <td className="hidden max-w-[10rem] truncate text-sm text-ink-2 md:table-cell">{c.agent?.name ?? "—"}</td>
                    <td className="text-sm tabular-nums text-ink-2">{duration(c.durationSec)}</td>
                    <td><OutcomeBadge outcome={c.outcome} status={c.status} /></td>
                    <td className="hidden whitespace-nowrap text-sm text-muted sm:table-cell" title={formatDateTime(c.startedAt, s.timezone)}>{timeAgo(c.startedAt, now, s.timezone)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="p-5"><Empty>No calls yet. Make a test call or add contacts.</Empty></div>}
      </Card>
    </>
  );
}
