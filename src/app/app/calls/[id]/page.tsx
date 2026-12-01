import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { notFound } from "next/navigation";
import { ArrowLeft, AudioLines, MessageSquareText, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { isPlatformAdmin } from "@/lib/auth/platform";
import { friendlyEndedReason } from "@/lib/white-label";
import { formatPaise } from "@/lib/wallet-math";
import { formatPhone } from "@/lib/phone";
import { getSettings } from "@/lib/settings";
import { cn, duration, formatDateTime, usd } from "@/lib/util";
import { AutoRefresh } from "../../_components/AutoRefresh";
import { Badge, Card, CardHeader, DIRECTION, Empty, OutcomeBadge } from "../../_components/ui";
import { RecordingPlayer } from "./RecordingPlayer";

export const metadata: Metadata = { title: "Call" };

/** "1:05" from the start of the call. */
function clockFrom(start: Date, at: Date) {
  const s = Math.max(0, Math.round((at.getTime() - start.getTime()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default async function CallPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const db = user.db;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const s = await getSettings(user.orgId);
  const call = await db.call.findUnique({
    where: { id },
    include: { contact: true, messages: { orderBy: { seq: "asc" } }, tasks: true, appointments: true, agent: { select: { id: true, name: true } } },
  });
  if (!call) notFound();
  const live = !call.endedAt;
  const platform = await isPlatformAdmin(user);
  const billed = call.billedPaise != null
    ? `${formatPaise(call.billedPaise)}${call.billedSeconds ? ` · ${Math.round(call.billedSeconds / 60)} min billed` : ""}`
    : live ? "after the call" : "—";
  const facts: [string, React.ReactNode][] = [
    ["Type", DIRECTION[call.direction]],
    ["Agent", call.agent ? <Link key="a" href={`/app/agents/${call.agent.id}`} className="text-primary hover:underline">{call.agent.name}</Link> : "—"],
    ...(platform ? [["Voice provider", call.provider === "dograh" ? "Dograh" : "Vapi"] as [string, React.ReactNode]] : []),
    ["Started", formatDateTime(call.startedAt, s.timezone)],
    ["Length", duration(call.durationSec)],
    ["From", call.fromNumber ? formatPhone(call.fromNumber) : "—"],
    ["To", call.toNumber ? formatPhone(call.toNumber) : "—"],
    ["Ended because", (platform ? call.endedReason : friendlyEndedReason(call.endedReason)) ?? (live ? "still live" : "—")],
    ...(platform ? [["Provider cost", call.costCents != null ? usd(call.costCents) : "—"] as [string, React.ReactNode]] : []),
    ["Charged", billed],
  ];
  return (
    <>
      {live && <AutoRefresh seconds={5} />}
      <Link href="/app/calls" className="mb-4 inline-flex items-center gap-1.5 text-sm font-bold text-primary"><ArrowLeft size={16} /> Calls</Link>
      <div className="glass mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl p-5 sm:p-6">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold tracking-[-0.02em] sm:text-2xl">
            {call.contact ? <Link href={`/app/contacts/${call.contact.id}`} className="hover:underline">{call.contact.name || formatPhone(call.contact.phone)}</Link> : "Browser test call"}
          </h1>
          <p className="text-sm text-muted">{DIRECTION[call.direction]} call · {formatDateTime(call.startedAt, s.timezone)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <OutcomeBadge outcome={call.outcome} status={call.status} />
          {call.isTest && <Badge>test</Badge>}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader title="Transcript" sub={live ? "Appears when the call ends" : `${call.messages.filter((m) => m.role !== "tool").length} turns`} icon={MessageSquareText} />
          {call.messages.length ? (
            <ol className="space-y-3 rounded-xl bg-canvas p-3 sm:p-4">
              {call.messages.filter((m) => m.role !== "tool").map((m) => (
                <li key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                  <div className={cn("max-w-[85%] rounded-xl px-4 py-2.5 text-sm leading-relaxed", m.role === "user" ? "rounded-br-sm bg-primary/12 text-ink ring-1 ring-primary/25" : "rounded-bl-sm bg-card text-ink ring-1 ring-line")}>
                    <p className={cn("mb-0.5 flex items-center gap-2 text-[0.68rem] font-semibold", m.role === "user" ? "text-primary" : "text-inbound")}>
                      {m.role === "user" ? "Caller" : "Agent"}
                      <time dateTime={m.at.toISOString()} className={cn("font-normal", "text-muted")}>{clockFrom(call.startedAt, m.at)}</time>
                    </p>
                    {m.text}
                  </div>
                </li>
              ))}
            </ol>
          ) : <Empty>{live ? "The call is in progress…" : "No transcript for this call."}</Empty>}
        </Card>
        <div className="space-y-5">
          {/* A Vapi call that was answered may get its recording link later: the player asks Vapi for it then. */}
          {(call.recordingUrl || (call.provider === "vapi" && call.externalId && call.endedAt && (call.durationSec ?? 0) > 0)) && (
            <Card>
              <CardHeader title="Recording" sub={call.durationSec ? `${duration(call.durationSec)} · ${formatDateTime(call.startedAt, s.timezone)}` : undefined} icon={AudioLines}>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-failed/12 px-2 py-1 text-[0.68rem] font-bold tracking-wider text-failed ring-1 ring-failed/25">
                  <span className="h-2 w-2 rounded-full bg-failed" /> REC
                </span>
              </CardHeader>
              <RecordingPlayer callId={call.id} />
            </Card>
          )}
          <Card>
            <CardHeader title="AI summary" icon={Sparkles} />
            <p className="whitespace-pre-wrap rounded-xl bg-mint-50 p-4 text-sm leading-relaxed text-ink">{call.summary || "No summary yet."}</p>
            {(call.appointments.length > 0 || call.tasks.length > 0) && (
              <ul className="mt-4 space-y-1.5 text-sm">
                {call.appointments.map((a) => <li key={a.id} className="soft rounded-xl px-3 py-2">📅 Appointment {formatDateTime(a.startsAt, s.timezone)}</li>)}
                {call.tasks.map((t) => <li key={t.id} className="soft rounded-xl px-3 py-2">{t.type === "CALLBACK" ? "📞" : "📝"} {t.title}</li>)}
              </ul>
            )}
          </Card>
          <Card>
            <dl className="divide-y divide-line text-sm">
              {facts.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 py-2"><dt className="text-muted">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>
              ))}
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}
