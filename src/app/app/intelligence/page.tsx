import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { BadgeCheck, BrainCircuit, CircleHelp, Flame, ListChecks, MessagesSquare, Workflow } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { orgEntitlement } from "@/lib/billing/entitlement";
import { overview } from "@/lib/intel-admin/conversations";
import { LEAD_STATUS_LABEL, type LeadStatus } from "@/lib/intel/types";
import { MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { formatDateTime } from "@/lib/util";
import { Card, CardHeader, Empty, PageTitle, Stat } from "../_components/ui";
import { ExtractionActivity, LeadDonut } from "./Charts";
import { IntelTabs, LEAD_HEX, LeadBadge, PlanGate, pct } from "./_ui";

export const metadata: Metadata = { title: "Conversation Intelligence" };

export default async function IntelligenceOverview({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const user = await requireUser();
  const s = await getSettings(user.orgId);
  const d = Number((await searchParams).days);
  const days = [7, 30, 90].includes(d) ? d : 30;
  const [data, ent] = await Promise.all([overview(user.db, s.timezone, days), orgEntitlement(user.orgId)]);
  const k = data.kpis;
  const activity = data.answersPerDay.map((p) => ({ ...p, label: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${p.day}T12:00:00Z`)) }));
  const leads = (Object.keys(LEAD_STATUS_LABEL) as LeadStatus[]).filter((l) => data.leadStatus[l]).map((l) => ({ name: LEAD_STATUS_LABEL[l], value: data.leadStatus[l], color: LEAD_HEX[l] }));
  const hasActivity = activity.some((p) => p.extracted + p.verified + p.needs_clarification + p.failed > 0);

  return (
    <>
      <PageTitle eyebrow="Intelligence" title="Conversation Intelligence" sub="What your agents asked, what customers answered, and which leads are ready — extracted automatically from every call.">
        <div className="flex rounded-lg border border-line bg-card p-1" role="group" aria-label="Period">
          {[7, 30, 90].map((n) => (
            <Link key={n} href={`/app/intelligence?days=${n}`} aria-current={n === days ? "true" : undefined} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${n === days ? "bg-card-2 text-primary ring-1 ring-line" : "text-ink-2 hover:bg-subtle"}`}>{n} days</Link>
          ))}
        </div>
      </PageTitle>
      <IntelTabs current="overview" canManage={MANAGERS.includes(user.role)} />
      {!ent.active && <PlanGate message={ent.message ?? "Choose a plan to continue."} />}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Conversations" value={k.conversations} hint={`Last ${days} days`} icon={MessagesSquare} />
        <Stat label="Questions asked" value={k.questionsAsked} hint="Answer slots recorded" icon={ListChecks} />
        <Stat label="Answers extracted" value={k.answersExtracted} hint={`${k.incomplete} required incomplete`} icon={BrainCircuit} />
        <Stat label="Qualified leads" value={k.qualifiedLeads} hint="Hot + qualified" icon={Flame} />
        <Stat label="Verification rate" value={pct(k.verificationRate)} hint="Verified ÷ extracted" icon={BadgeCheck} />
        <Stat label="Incomplete answers" value={k.incomplete} hint="Required, unclear or failed" icon={CircleHelp} />
        <Stat label="Active automations" value={k.activeAutomations} hint="n8n, webhooks, Sheets" icon={Workflow} />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Extraction activity" sub="Answers per day by status" />
          {hasActivity ? <ExtractionActivity data={activity} /> : <Empty>No answers extracted in this period yet. Assign a questionnaire to an agent and make a call.</Empty>}
        </Card>
        <Card>
          <CardHeader title="Leads" sub="Lead status after post-call analysis" />
          {leads.length ? <LeadDonut data={leads} /> : <Empty>No analysed calls yet.</Empty>}
        </Card>
      </div>

      <Card className="mt-5" flush>
        <div className="p-5 pb-0 sm:p-6 sm:pb-0"><CardHeader title="Recent conversations" sub="Newest calls with extracted data" /></div>
        {data.recent.length ? (
          <ul className="divide-y divide-line">
            {data.recent.map((r) => {
              const answered = Object.values(r.answers).filter((a) => a.status === "extracted" || a.status === "verified").length;
              return (
                <li key={r.callId}>
                  <Link href={`/app/intelligence/conversations/${r.callId}`} className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-canvas sm:px-6">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{r.contact?.name || r.contact?.phone || `Call #${r.callId}`}</span>
                      <span className="block truncate text-xs text-muted">{formatDateTime(r.startedAt, s.timezone)} · {r.agent?.name ?? "—"} · {r.questionnaire?.name ?? "No questionnaire"} · {answered} answer{answered === 1 ? "" : "s"}</span>
                    </span>
                    {r.live ? <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-50 px-2.5 py-1 text-xs font-bold text-primary-strong"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" /> Live</span> : <LeadBadge status={r.leadStatus} score={r.leadScore} />}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="p-5 sm:p-6"><Empty>No conversations yet.</Empty></div>
        )}
      </Card>
    </>
  );
}
