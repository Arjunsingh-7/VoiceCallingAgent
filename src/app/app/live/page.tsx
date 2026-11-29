import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { Activity, PhoneCall, PhoneIncoming, PhoneMissed, PhoneOutgoing, Radio } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { formatPhone } from "@/lib/phone";
import { getSettings } from "@/lib/settings";
import { duration, formatDateTime, startOfDay } from "@/lib/util";
import { AutoRefresh } from "../_components/AutoRefresh";
import { Avatar, Badge, Card, CardHeader, DIRECTION, DIRECTION_TONE, Empty, LiveStatusBadge, OutcomeBadge, PageTitle, Stat } from "../_components/ui";
import { LiveTimer } from "./LiveTimer";

export const metadata: Metadata = { title: "Live calls" };

const LIVE = ["queued", "ringing", "in-progress", "forwarding"];

const numberOf = (c: { contact: { phone: string } | null; toNumber: string | null; fromNumber: string | null; direction: string }) => {
  const n = c.contact?.phone ?? (c.direction === "INBOUND" ? c.fromNumber : c.toNumber);
  return n ? formatPhone(n) : "Browser test";
};

/** Real-time call centre: calls happening right now and the ones that just ended. */
export default async function LiveCallsPage() {
  const user = await requireUser();
  const db = user.db;
  const s = await getSettings(user.orgId);
  const now = new Date();
  const today = startOfDay(s.timezone, now);
  const recentSince = new Date(now.getTime() - 30 * 60_000);
  const select = {
    id: true, direction: true, status: true, startedAt: true, answeredAt: true, endedAt: true, outcome: true, durationSec: true,
    toNumber: true, fromNumber: true, isTest: true,
    contact: { select: { name: true, phone: true } },
    agent: { select: { id: true, name: true } },
  } as const;
  const [live, recent, todayTotal, todayAnswered, todayMissed] = await Promise.all([
    db.call.findMany({ where: { endedAt: null, status: { in: LIVE } }, orderBy: { startedAt: "asc" }, take: 200, select }),
    db.call.findMany({ where: { endedAt: { gte: recentSince } }, orderBy: { endedAt: "desc" }, take: 25, select }),
    db.call.count({ where: { isTest: false, startedAt: { gte: today } } }),
    db.call.count({ where: { isTest: false, startedAt: { gte: today }, answeredAt: { not: null } } }),
    db.call.count({ where: { isTest: false, startedAt: { gte: today }, outcome: { in: ["NO_ANSWER", "BUSY", "VOICEMAIL"] } } }),
  ]);
  const ringing = live.filter((c) => c.status === "ringing" || c.status === "queued").length;
  const inProgress = live.filter((c) => c.status === "in-progress" || c.status === "forwarding").length;

  return (
    <>
      <AutoRefresh seconds={4} />
      <PageTitle eyebrow="Call centre" title="Live calls" sub="Calls happening right now across all your agents. This page refreshes itself every few seconds.">
        <span className="inline-flex items-center gap-2 rounded-lg bg-card px-3 py-2 text-xs font-semibold text-ink-2 ring-1 ring-line">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-connected opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-connected" />
          </span>
          Live · updates every 4 s
        </span>
      </PageTitle>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Live now" value={live.length} hint={`${ringing} ringing · ${inProgress} in progress`} icon={Radio} />
        <Stat label="Calls today" value={todayTotal} hint="Excludes browser tests" icon={PhoneCall} />
        <Stat label="Answered today" value={todayAnswered} hint={todayTotal ? `${Math.round((todayAnswered / todayTotal) * 100)}% answer rate` : "No calls yet"} icon={Activity} />
        <Stat label="Missed today" value={todayMissed} hint="No answer, busy or voicemail" icon={PhoneMissed} />
      </div>

      <Card flush className="mt-5 overflow-hidden">
        <div className="p-5 pb-0 sm:p-6 sm:pb-0"><CardHeader title="On the line now" sub={live.length ? `${live.length} active call${live.length === 1 ? "" : "s"}` : "Nothing live right now"} icon={Radio} /></div>
        {live.length ? (
          <ul className="divide-y divide-line">
            {live.map((c) => (
              <li key={c.id}>
                <Link href={`/app/calls/${c.id}`} className="grid grid-cols-1 items-center gap-3 px-5 py-4 transition-colors hover:bg-canvas sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto_auto] sm:px-6">
                  <span className="flex min-w-0 items-center gap-3">
                    <Avatar name={c.contact?.name ?? c.contact?.phone} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-ink">{c.contact?.name || numberOf(c)}</span>
                      <span className="flex items-center gap-1.5 truncate text-xs text-muted">
                        {c.direction === "INBOUND" ? <PhoneIncoming size={12} /> : <PhoneOutgoing size={12} />} {numberOf(c)}
                      </span>
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <Badge tone={DIRECTION_TONE[c.direction] ?? "grey"}>{DIRECTION[c.direction]}</Badge>
                    {c.agent && <span className="truncate text-xs font-medium text-ink-2">{c.agent.name}</span>}
                  </span>
                  <LiveStatusBadge status={c.status} />
                  <span className="text-ink sm:w-16 sm:text-right"><LiveTimer since={(c.answeredAt ?? c.startedAt).toISOString()} /></span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-5 sm:p-6"><Empty>No calls are live right now. Incoming and outgoing calls appear here the moment they start ringing.</Empty></div>
        )}
      </Card>

      <Card flush className="mt-5 overflow-hidden">
        <div className="p-5 pb-0 sm:p-6 sm:pb-0"><CardHeader title="Recently ended" sub="Last 30 minutes" icon={PhoneCall} /></div>
        {recent.length ? (
          <ul className="divide-y divide-line">
            {recent.map((c) => (
              <li key={c.id}>
                <Link href={`/app/calls/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-colors hover:bg-canvas sm:px-6">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{c.contact?.name || numberOf(c)}</span>
                    <span className="block truncate text-xs text-muted">{c.agent?.name ? `${c.agent.name} · ` : ""}{formatDateTime(c.endedAt ?? c.startedAt, s.timezone)} · {duration(c.durationSec)}</span>
                  </span>
                  <Badge tone={DIRECTION_TONE[c.direction] ?? "grey"}>{DIRECTION[c.direction]}</Badge>
                  <OutcomeBadge outcome={c.outcome} status={c.status} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-5 sm:p-6"><Empty>No calls ended in the last 30 minutes.</Empty></div>
        )}
      </Card>
      <p className="mt-4 text-xs text-muted">Live data is refreshed by polling every 4 seconds while this tab is open (serverless hosting cannot keep WebSockets open). Timers tick in your browser.</p>
    </>
  );
}
