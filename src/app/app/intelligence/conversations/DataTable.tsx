"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import Link from "@/components/PortalLink";
import { useMemo, useState } from "react";
import { createColumnHelper, rowSelectionFeature, tableFeatures, useTable, type RowSelectionState } from "@tanstack/react-table";
import { Download } from "lucide-react";
import { ANSWER_STATUS_LABEL, LEAD_STATUS_LABEL, type AnswerStatus, type LeadStatus } from "@/lib/intel/types";
import { cn } from "@/lib/util";
import { exportFromTableAction } from "./actions";

export type TableRow = {
  callId: number;
  date: string;
  live: boolean;
  name: string | null;
  phone: string | null;
  agent: string | null;
  questionnaire: string | null;
  leadStatus: LeadStatus | null;
  leadScore: number | null;
  verification: "verified" | "partial" | "unverified" | "none";
  answers: Record<string, { value: string; status: AnswerStatus }>;
  answerCount: number;
};

const DOT: Record<AnswerStatus, string> = { pending: "bg-slate-400", extracted: "bg-primary", verified: "bg-connected", needs_clarification: "bg-ringing", failed: "bg-failed" };
const LEAD: Record<LeadStatus, string> = {
  hot: "bg-missed/12 text-missed", warm: "bg-warning/12 text-warning", cold: "bg-subtle text-ink-2", not_interested: "bg-subtle text-muted",
  callback_required: "bg-transferred/12 text-transferred", qualified: "bg-connected/12 text-connected", disqualified: "bg-failed/12 text-failed",
};
const VER: Record<TableRow["verification"], string> = { verified: "Verified", partial: "Partly verified", unverified: "Not verified", none: "—" };

/** TanStack Table v9: only the row-selection feature is registered (filtering / paging happen on the server). */
const features = tableFeatures({ rowSelectionFeature });
const col = createColumnHelper<typeof features, TableRow>();

/** Extracted data grid (TanStack Table): selectable rows, dynamic question columns, bulk export. */
export function DataTable({ rows, fields, filtersJson, total, canExport }: { rows: TableRow[]; fields: { key: string; label: string }[]; filtersJson: string; total: number; canExport: boolean }) {
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [state, action, pending] = useActionState(exportFromTableAction, undefined);

  const columns = useMemo(
    () => col.columns([
      col.display({
        id: "select",
        header: ({ table }) => <input type="checkbox" aria-label="Select all rows on this page" checked={table.getIsAllRowsSelected()} onChange={table.getToggleAllRowsSelectedHandler()} />,
        cell: ({ row }) => <input type="checkbox" aria-label={`Select call ${row.original.callId}`} checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} />,
      }),
      col.accessor("name", {
        header: "Customer",
        cell: ({ row }) => (
          <Link href={`/app/intelligence/conversations/${row.original.callId}`} className="block min-w-[10rem] hover:text-primary">
            <span className="block font-semibold text-ink">{row.original.name || "Unknown caller"}</span>
            <span className="block text-xs text-muted">{row.original.phone ?? "—"}</span>
          </Link>
        ),
      }),
      col.accessor("agent", { header: "Agent", cell: (c) => <span className="whitespace-nowrap">{c.getValue() ?? "—"}</span> }),
      col.accessor("callId", { header: "Call ID", cell: (c) => <span className="font-mono text-xs">#{c.getValue()}</span> }),
      ...(fields.length
        ? fields.map((f) =>
            col.display({
              id: `q_${f.key}`,
              header: f.label,
              cell: ({ row }) => {
                const a = row.original.answers[f.key];
                if (!a) return <span className="text-xs text-muted">Not answered</span>;
                return (
                  <span className="flex max-w-[14rem] items-center gap-1.5" title={ANSWER_STATUS_LABEL[a.status]}>
                    <span className={cn("h-2 w-2 shrink-0 rounded-full", DOT[a.status])} aria-hidden />
                    <span className="truncate">{a.value}</span>
                    <span className="sr-only">({ANSWER_STATUS_LABEL[a.status]})</span>
                  </span>
                );
              },
            }),
          )
        : [
            col.display({ id: "questionnaire", header: "Questionnaire", cell: ({ row }) => row.original.questionnaire ?? <span className="text-muted">—</span> }),
            col.display({ id: "answers", header: "Answers", cell: ({ row }) => row.original.answerCount }),
          ]),
      col.accessor("leadStatus", {
        header: "Lead",
        cell: ({ row }) => {
          const s = row.original.leadStatus;
          if (row.original.live) return <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-50 px-2 py-0.5 text-xs font-bold text-primary-strong"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" /> Live</span>;
          return s ? <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold", LEAD[s])}>{LEAD_STATUS_LABEL[s]}</span> : <span className="text-xs text-muted">—</span>;
        },
      }),
      col.accessor("leadScore", { header: "Score", cell: (c) => <span className="digits text-sm">{c.getValue() ?? "—"}</span> }),
      col.accessor("date", { header: "Call date", cell: (c) => <span className="whitespace-nowrap text-sm">{c.getValue()}</span> }),
      col.accessor("verification", { header: "Verification", cell: (c) => <span className="whitespace-nowrap text-sm">{VER[c.getValue()]}</span> }),
    ]),
    [fields],
  );

  const table = useTable({ features, data: rows, columns, state: { rowSelection: selection }, onRowSelectionChange: setSelection, getRowId: (r) => String(r.callId), enableRowSelection: true });
  const selected = Object.keys(selection).filter((k) => selection[k]);

  return (
    <div>
      {canExport && (
        <form action={action} className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          <input type="hidden" name="filters" value={filtersJson} />
          <input type="hidden" name="callIds" value={selected.join(",")} />
          <label className="sr-only" htmlFor="export-format">Format</label>
          <select id="export-format" name="format" className="input h-9 w-auto py-0 text-sm">
            <option value="xlsx">Excel (.xlsx)</option>
            <option value="csv">CSV</option>
          </select>
          <label className="sr-only" htmlFor="export-report">Report</label>
          <select id="export-report" name="report" className="input h-9 w-auto py-0 text-sm">
            <option value="records">Customer records</option>
            <option value="qa">Records + question/answer report</option>
          </select>
          <button className="btn btn-sm" disabled={pending}><Download size={14} /> {pending ? "Queuing…" : selected.length ? `Export ${selected.length} selected` : `Export all ${total} matching`}</button>
          {selected.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelection({})}>Clear selection</button>}
          {state?.error && <span role="alert" className="text-sm font-semibold text-failed">{state.error}</span>}
        </form>
      )}
      <div className="scroll-thin overflow-x-auto">
        <table className="table">
          <thead>
            {table.getHeaderGroups().map((g) => (
              <tr key={g.id}>{g.headers.map((h) => <th key={h.id} scope="col">{h.isPlaceholder ? null : <table.FlexRender header={h} />}</th>)}</tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((r) => (
              <tr key={r.id} aria-selected={r.getIsSelected()} className={r.getIsSelected() ? "bg-active" : undefined}>
                {r.getAllCells().map((c) => <td key={c.id}>{<table.FlexRender cell={c} />}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
