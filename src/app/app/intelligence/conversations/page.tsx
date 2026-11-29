import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { Database, Filter } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { orgEntitlement } from "@/lib/billing/entitlement";
import { pageParams } from "@/lib/api/pagination";
import { filtersFrom, listConversations } from "@/lib/intel-admin/conversations";
import { ANSWER_STATUSES, ANSWER_STATUS_LABEL, LEAD_STATUSES, LEAD_STATUS_LABEL } from "@/lib/intel/types";
import { MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { formatDateTime } from "@/lib/util";
import { AutoRefresh } from "../../_components/AutoRefresh";
import { Card, CardHeader, Empty, PageTitle, Pager } from "../../_components/ui";
import { IntelTabs, PlanGate } from "../_ui";
import { DataTable, type TableRow } from "./DataTable";

export const metadata: Metadata = { title: "Extracted data" };

type SP = Record<string, string | string[] | undefined>;

export default async function ConversationsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const s = await getSettings(user.orgId);
  const raw = await searchParams;
  const sp = new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  const filters = filtersFrom(sp);
  const p = pageParams(sp, { pageSize: 25 });
  const [{ rows, total }, agents, questionnaires, ent] = await Promise.all([
    listConversations(user.db, filters, s.timezone, p),
    user.db.agent.findMany({ orderBy: { id: "asc" }, select: { id: true, name: true } }),
    user.db.questionnaire.findMany({ where: { deletedAt: null, isTemplate: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    orgEntitlement(user.orgId),
  ]);
  const fields = filters.questionnaireId
    ? await user.db.questionnaireField.findMany({ where: { questionnaireId: filters.questionnaireId, deletedAt: null }, orderBy: { position: "asc" }, select: { key: true, label: true } })
    : [];
  const tableRows: TableRow[] = rows.map((r) => ({
    callId: r.callId,
    date: formatDateTime(r.startedAt, s.timezone),
    live: r.live,
    name: r.contact?.name ?? null,
    phone: r.contact?.phone ?? null,
    agent: r.agent?.name ?? null,
    questionnaire: r.questionnaire?.name ?? null,
    leadStatus: r.leadStatus,
    leadScore: r.leadScore,
    verification: r.verification,
    answers: Object.fromEntries(Object.entries(r.answers).map(([k, a]) => [k, { value: a.value, status: a.status }])),
    answerCount: Object.values(r.answers).filter((a) => a.status === "extracted" || a.status === "verified").length,
  }));
  const pages = Math.max(1, Math.ceil(total / p.pageSize));
  const link = (page: number) => {
    const u = new URLSearchParams(sp);
    u.set("page", String(page));
    return `/app/intelligence/conversations?${u}`;
  };
  const canManage = MANAGERS.includes(user.role);
  const anyLive = rows.some((r) => r.live);

  return (
    <>
      {anyLive && <AutoRefresh seconds={5} />}
      <PageTitle eyebrow="Intelligence" title="Extracted data" sub="Every answer your agents collected, with lead status and verification. Filter, check and export." />
      <IntelTabs current="conversations" canManage={canManage} />
      {!ent.active && <PlanGate message={ent.message ?? "Choose a plan to continue."} />}

      <Card className="mb-4">
        <CardHeader title="Filters" icon={Filter} />
        <form action="/app/intelligence/conversations" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block lg:col-span-2"><span className="text-xs font-semibold text-muted">Search</span><input name="q" defaultValue={filters.q ?? ""} placeholder="Name, phone or call ID" className="input mt-1" /></label>
          <label className="block"><span className="text-xs font-semibold text-muted">From</span><input type="date" name="from" defaultValue={filters.from ?? ""} className="input mt-1" /></label>
          <label className="block"><span className="text-xs font-semibold text-muted">To</span><input type="date" name="to" defaultValue={filters.to ?? ""} className="input mt-1" /></label>
          <label className="block"><span className="text-xs font-semibold text-muted">Agent</span>
            <select name="agentId" defaultValue={filters.agentId?.toString() ?? ""} className="input mt-1"><option value="">All agents</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          </label>
          <label className="block"><span className="text-xs font-semibold text-muted">Questionnaire (shows its questions as columns)</span>
            <select name="questionnaireId" defaultValue={filters.questionnaireId ?? ""} className="input mt-1"><option value="">All</option>{questionnaires.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select>
          </label>
          <label className="block"><span className="text-xs font-semibold text-muted">Lead status</span>
            <select name="leadStatus" defaultValue={filters.leadStatus ?? ""} className="input mt-1"><option value="">Any</option>{LEAD_STATUSES.map((l) => <option key={l} value={l}>{LEAD_STATUS_LABEL[l]}</option>)}</select>
          </label>
          <label className="block"><span className="text-xs font-semibold text-muted">Has an answer that is</span>
            <select name="verification" defaultValue={filters.verification ?? ""} className="input mt-1"><option value="">Any</option>{ANSWER_STATUSES.map((v) => <option key={v} value={v}>{ANSWER_STATUS_LABEL[v]}</option>)}</select>
          </label>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
            <button className="btn btn-sm">Apply filters</button>
            <Link href="/app/intelligence/conversations" className="btn btn-ghost btn-sm">Reset</Link>
          </div>
        </form>
      </Card>

      <Card flush className="overflow-hidden">
        <div className="p-5 pb-3 sm:p-6 sm:pb-3"><CardHeader title="Conversations" sub={`${total} matching`} icon={Database} /></div>
        {tableRows.length ? (
          <>
            <DataTable rows={tableRows} fields={fields} filtersJson={JSON.stringify({ ...filters, callIds: undefined })} total={total} canExport={canManage && ent.active} />
            <Pager page={p.page} pages={pages} href={link} />
          </>
        ) : (
          <div className="px-5 pb-6 sm:px-6"><Empty>No conversations match. Calls appear here once an agent with a questionnaire takes or makes a call.</Empty></div>
        )}
      </Card>
    </>
  );
}
