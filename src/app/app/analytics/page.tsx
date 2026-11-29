import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { BarChart3, CalendarCheck, Clock, PhoneCall, PieChart, TrendingUp, Users, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { isPlatformAdmin } from "@/lib/auth/platform";
import { formatPaise } from "@/lib/wallet-math";
import { getSettings } from "@/lib/settings";
import { cn, dayKey, duration, startOfDay, usd } from "@/lib/util";
import { Card, CardHeader, Empty, OUTCOME, PageTitle, Stat } from "../_components/ui";
import { ByAgent, CallsPerDay, OutcomeDonut, type AgentPoint, type DayPoint, type Slice } from "./Charts";

export const metadata: Metadata = { title: "Analytics" };

const RANGES = [7, 30, 90] as const;

/** Result colours (MultiVoice design list: completed slate, failed red, missed orange, transferred indigo …). */
const OUTCOME_COLOR: Record<string, string> = {
  APPOINTMENT_BOOKED: "var(--chart-green)", INTERESTED: "var(--chart-lime)", CALLBACK: "var(--chart-violet)", FOLLOW_UP: "var(--chart-amber)", TRANSFERRED: "var(--chart-indigo)",
  COMPLETED: "var(--color-muted)", NOT_INTERESTED: "var(--chart-grey)", NO_ANSWER: "var(--chart-orange)", BUSY: "var(--chart-orange)", VOICEMAIL: "var(--chart-bar-muted)", DNC: "var(--chart-rose)", FAILED: "var(--chart-red)",
};

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const user = await requireUser();
  const db = user.db;
  const s = await getSettings(user.orgId);
  const asked = Number((await searchParams).days);
  const days = RANGES.find((d) => d === asked) ?? 30;
  const now = new Date();
  const today = startOfDay(s.timezone, now);
  const since = new Date(today.getTime() - (days - 1) * 86_400_000);
  const where = { isTest: false, startedAt: { gte: since } };

  const [calls, agents] = await Promise.all([
    db.call.findMany({ where, select: { startedAt: true, direction: true, answeredAt: true, durationSec: true, outcome: true, costCents: true, billedPaise: true, agentId: true }, take: 50_000 }),
    db.agent.findMany({ select: { id: true, name: true }, orderBy: [{ isDefault: "desc" }, { id: "asc" }] }),
  ]);

  // Calls per day in the business's time zone.
  const perDay = new Map<string, DayPoint>();
  const fmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: s.timezone });
  for (let i = 0; i < days; i++) {
    const d = new Date(since.getTime() + i * 86_400_000 + 12 * 3_600_000);
    perDay.set(dayKey(d, s.timezone), { label: fmt.format(d), inbound: 0, outbound: 0 });
  }
  for (const c of calls) {
    const p = perDay.get(dayKey(c.startedAt, s.timezone));
    if (!p) continue;
    if (c.direction === "OUTBOUND") p.outbound++;
    else p.inbound++;
  }

  const outcomes = new Map<string, number>();
  for (const c of calls) if (c.outcome) outcomes.set(c.outcome, (outcomes.get(c.outcome) ?? 0) + 1);
  const slices: Slice[] = [...outcomes.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ name: OUTCOME[k]?.label ?? k, value: v, color: OUTCOME_COLOR[k] ?? "var(--chart-grey)" }));

  const byAgent: AgentPoint[] = agents
    .map((a) => {
      const mine = calls.filter((c) => c.agentId === a.id);
      return { name: a.name.length > 16 ? `${a.name.slice(0, 15)}…` : a.name, calls: mine.length, answered: mine.filter((c) => c.answeredAt).length };
    })
    .filter((a) => a.calls > 0);

  const total = calls.length;
  const answered = calls.filter((c) => c.answeredAt).length;
  const talked = calls.filter((c) => c.answeredAt && c.durationSec);
  const avgSec = talked.length ? Math.round(talked.reduce((n, c) => n + (c.durationSec ?? 0), 0) / talked.length) : 0;
  const bookings = calls.filter((c) => c.outcome === "APPOINTMENT_BOOKED").length;
  // Platform owner: the provider's cost (USD). Customers: what their wallet was charged (₹).
  const platform = await isPlatformAdmin(user);
  const cost = calls.reduce((n, c) => n + (c.costCents ?? 0), 0);
  const billed = calls.reduce((n, c) => n + (c.billedPaise ?? 0), 0);
  const inbound = calls.filter((c) => c.direction === "INBOUND").length;

  return (
    <>
      <PageTitle eyebrow="Overview" title="Analytics" sub={`How your agents performed in the last ${days} days (browser test calls excluded).`}>
        <nav aria-label="Range" className="inline-flex rounded-lg bg-card p-1 ring-1 ring-line">
          {RANGES.map((d) => (
            <Link key={d} href={`/app/analytics?days=${d}`} aria-current={d === days ? "page" : undefined}
              className={cn("rounded-md px-3 py-1.5 text-sm font-semibold transition-colors", d === days ? "bg-card-2 text-primary ring-1 ring-line" : "text-ink-2 hover:bg-subtle")}>
              {d} days
            </Link>
          ))}
        </nav>
      </PageTitle>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <Stat label="Total calls" value={total} hint={`${inbound} in · ${total - inbound} out`} icon={PhoneCall} />
        <Stat label="Answer rate" value={total ? `${Math.round((answered / total) * 100)}%` : "—"} hint={`${answered} answered`} icon={TrendingUp} />
        <Stat label="Avg duration" value={avgSec ? duration(avgSec) : "—"} hint="Answered calls" icon={Clock} />
        <Stat label="Bookings" value={bookings} hint={total ? `${Math.round((bookings / total) * 100)}% of calls` : "None yet"} icon={CalendarCheck} />
        {platform ? (
          <Stat label="Provider cost" value={usd(cost)} hint={total ? `${usd(Math.round(cost / total))} per call` : "No calls"} icon={Wallet} />
        ) : (
          <Stat label="Charged" value={formatPaise(billed)} hint={total ? `${formatPaise(Math.round(billed / total))} per call` : "No calls"} icon={Wallet} />
        )}
      </div>

      <Card className="mt-5">
        <CardHeader title="Calls per day" sub="Inbound and outbound" icon={BarChart3} />
        {total ? <CallsPerDay data={[...perDay.values()]} /> : <Empty>No calls in this period yet. Charts fill in as your agents take and place calls.</Empty>}
      </Card>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Call results" sub="Finished calls by outcome" icon={PieChart} />
          {slices.length ? <OutcomeDonut data={slices} /> : <Empty>No finished calls in this period.</Empty>}
        </Card>
        <Card>
          <CardHeader title="Calls by agent" sub="Calls and answered calls" icon={Users} />
          {byAgent.length ? <ByAgent data={byAgent} /> : <Empty>No agent has taken a call in this period.</Empty>}
        </Card>
      </div>
    </>
  );
}
