import type { Metadata } from "next";
import { Download, FileSpreadsheet } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { orgEntitlement } from "@/lib/billing/entitlement";
import { MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { formatDateTime } from "@/lib/util";
import { AutoRefresh } from "../../_components/AutoRefresh";
import { Badge, Card, CardHeader, Empty, PageTitle, type Tone } from "../../_components/ui";
import { IntelTabs, PlanGate } from "../_ui";
import { ExportForm } from "./ExportForm";

export const metadata: Metadata = { title: "Exports" };

const STATUS: Record<string, { label: string; tone: Tone }> = {
  queued: { label: "Queued", tone: "grey" },
  running: { label: "Building", tone: "amber" },
  done: { label: "Ready", tone: "green" },
  failed: { label: "Failed", tone: "red" },
  expired: { label: "Expired", tone: "grey" },
};

export default async function ExportsPage({ searchParams }: { searchParams: Promise<{ queued?: string }> }) {
  const user = await requireUser();
  const s = await getSettings(user.orgId);
  const { queued } = await searchParams;
  const canManage = MANAGERS.includes(user.role);
  const [jobs, agents, questionnaires, ent] = await Promise.all([
    user.db.exportJob.findMany({ orderBy: { createdAt: "desc" }, take: 50, select: { id: true, status: true, format: true, filters: true, rowCount: true, fileName: true, error: true, createdAt: true, finishedAt: true, expiresAt: true } }),
    user.db.agent.findMany({ orderBy: { id: "asc" }, select: { id: true, name: true } }),
    user.db.questionnaire.findMany({ where: { deletedAt: null, isTemplate: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    orgEntitlement(user.orgId),
  ]);
  const busy = jobs.some((j) => j.status === "queued" || j.status === "running");
  return (
    <>
      {busy && <AutoRefresh seconds={3} />}
      <PageTitle eyebrow="Intelligence" title="Exports" sub="Download customer records and question-and-answer reports as Excel or CSV." />
      <IntelTabs current="exports" canManage={canManage} />
      {!ent.active && <PlanGate message={ent.message ?? "Choose a plan to continue."} />}
      {queued && <p role="status" className="mb-5 rounded-xl bg-mint-50 px-4 py-3 text-sm text-primary-strong ring-1 ring-primary/15">Export queued. It is listed below and becomes downloadable when ready.</p>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card flush className="overflow-hidden">
          <div className="p-5 pb-0 sm:p-6 sm:pb-0"><CardHeader title="Your exports" sub="Kept for 24 hours" icon={FileSpreadsheet} /></div>
          {jobs.length ? (
            <ul className="divide-y divide-line">
              {jobs.map((j) => {
                const st = STATUS[j.status] ?? { label: j.status, tone: "grey" as Tone };
                const f = (j.filters ?? {}) as { report?: string; from?: string; to?: string; callIds?: number[] };
                return (
                  <li key={j.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5 sm:px-6">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{j.fileName ?? `${f.report === "qa" ? "Q&A report" : "Customer records"} (${j.format.toUpperCase()})`}</span>
                      <span className="block truncate text-xs text-muted">
                        {formatDateTime(j.createdAt, s.timezone)}
                        {f.callIds?.length ? ` · ${f.callIds.length} selected calls` : f.from || f.to ? ` · ${f.from ?? "…"} → ${f.to ?? "…"}` : " · all calls"}
                        {j.rowCount !== null ? ` · ${j.rowCount} rows` : ""}
                        {j.status === "done" && j.expiresAt ? ` · until ${formatDateTime(j.expiresAt, s.timezone)}` : ""}
                      </span>
                      {j.error && <span className="block text-xs text-failed">{j.error}</span>}
                    </span>
                    <Badge tone={st.tone} dot>{st.label}</Badge>
                    {j.status === "done" && <a href={`/api/v1/exports/${j.id}/download`} className="btn btn-sm"><Download size={14} /> Download</a>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="p-5 sm:p-6"><Empty>No exports yet.</Empty></div>
          )}
        </Card>
        {canManage ? (
          <Card>
            <CardHeader title="New export" icon={Download} />
            <ExportForm agents={agents} questionnaires={questionnaires} />
          </Card>
        ) : (
          <Card><p className="text-sm text-muted">Managers can create exports.</p></Card>
        )}
      </div>
    </>
  );
}
