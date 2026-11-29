"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { CircleCheck, Download } from "lucide-react";
import { LEAD_STATUSES, LEAD_STATUS_LABEL } from "@/lib/intel/types";
import { requestExportAction } from "./actions";

export function ExportForm({ agents, questionnaires }: { agents: { id: number; name: string }[]; questionnaires: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(requestExportAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block"><span className="text-sm font-semibold">Format</span>
          <select name="format" className="input mt-1.5"><option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV</option></select>
        </label>
        <label className="block"><span className="text-sm font-semibold">Report</span>
          <select name="report" className="input mt-1.5"><option value="records">Customer records (one row per call)</option><option value="qa">Complete question &amp; answer report</option></select>
        </label>
        <label className="block"><span className="text-sm font-semibold">From</span><input type="date" name="from" className="input mt-1.5" /></label>
        <label className="block"><span className="text-sm font-semibold">To</span><input type="date" name="to" className="input mt-1.5" /></label>
        <label className="block"><span className="text-sm font-semibold">Agent</span>
          <select name="agentId" className="input mt-1.5"><option value="">All agents</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        </label>
        <label className="block"><span className="text-sm font-semibold">Questionnaire</span>
          <select name="questionnaireId" className="input mt-1.5"><option value="">All</option>{questionnaires.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select>
        </label>
        <label className="block"><span className="text-sm font-semibold">Lead status</span>
          <select name="leadStatus" className="input mt-1.5"><option value="">Any</option>{LEAD_STATUSES.map((l) => <option key={l} value={l}>{LEAD_STATUS_LABEL[l]}</option>)}</select>
        </label>
        <label className="flex items-center gap-2 self-end pb-3 text-sm font-semibold"><input type="checkbox" name="verifiedOnly" /> Only calls with verified answers</label>
      </div>
      <p className="text-xs text-muted">Every row includes the call ID and a link to the recording. Files are kept for 24 hours and can be downloaded only by your team.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={pending}><Download size={16} /> {pending ? "Queuing…" : "Create export"}</button>
        {state?.ok && <span role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-strong"><CircleCheck size={16} /> {state.ok}</span>}
        {state?.error && <span role="alert" className="text-sm font-semibold text-failed">{state.error}</span>}
      </div>
    </form>
  );
}
