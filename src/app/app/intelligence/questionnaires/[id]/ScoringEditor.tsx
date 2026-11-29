"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { useState } from "react";
import { CircleCheck, Plus, Trash2 } from "lucide-react";
import { CONDITION_OPERATORS, type ConditionOperator, type ScoringConfig } from "@/lib/intel/types";
import { saveScoringAction } from "../actions";

const OP_LABEL: Record<ConditionOperator, string> = { equals: "is", not_equals: "is not", contains: "contains", gt: "is more than", lt: "is less than", answered: "is answered" };

/** Explainable lead scoring: each matching rule adds (or removes) points with a reason shown next to the score. */
export function ScoringEditor({ questionnaireId, initial, fields }: { questionnaireId: string; initial: ScoringConfig; fields: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState(saveScoringAction, undefined);
  const [rules, setRules] = useState(initial.rules);
  const [hot, setHot] = useState(initial.thresholds.hot);
  const [warm, setWarm] = useState(initial.thresholds.warm);
  const payload = JSON.stringify({ rules: rules.filter((r) => r.fieldKey).map((r) => ({ ...r, value: r.operator === "answered" ? null : r.value })), thresholds: { hot, warm } });
  const set = (i: number, patch: Partial<ScoringConfig["rules"][number]>) => setRules(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={questionnaireId} />
      <input type="hidden" name="scoring" value={payload} />
      {rules.length === 0 && <p className="text-sm text-muted">No rules yet. Add points for answers that make a lead more (or less) valuable.</p>}
      {rules.map((r, i) => (
        <div key={i} className="grid grid-cols-1 gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1.2fr_auto_1fr_90px] sm:items-end">
          <label className="block"><span className="text-xs font-semibold text-muted">When</span>
            <select value={r.fieldKey} onChange={(e) => set(i, { fieldKey: e.target.value })} className="input mt-1">
              <option value="">Question…</option>
              {fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
          </label>
          <label className="block"><span className="sr-only">Operator</span>
            <select value={r.operator} onChange={(e) => set(i, { operator: e.target.value as ConditionOperator })} className="input mt-1">
              {CONDITION_OPERATORS.map((o) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
            </select>
          </label>
          <label className="block"><span className="sr-only">Value</span>
            <input value={r.value ?? ""} disabled={r.operator === "answered"} onChange={(e) => set(i, { value: e.target.value })} placeholder="Value" className="input mt-1" />
          </label>
          <label className="block"><span className="text-xs font-semibold text-muted">Points</span>
            <input type="number" min={-100} max={100} value={r.points} onChange={(e) => set(i, { points: Number(e.target.value) || 0 })} className="input mt-1" />
          </label>
          <label className="block sm:col-span-3"><span className="text-xs font-semibold text-muted">Reason (shown with the score)</span>
            <input value={r.reason} onChange={(e) => set(i, { reason: e.target.value })} maxLength={200} placeholder="e.g. Budget above ₹50 lakh" className="input mt-1" />
          </label>
          <button type="button" onClick={() => setRules(rules.filter((_, j) => j !== i))} className="btn btn-ghost btn-sm" aria-label="Remove rule"><Trash2 size={14} /></button>
        </div>
      ))}
      <button type="button" onClick={() => setRules([...rules, { fieldKey: fields[0]?.key ?? "", operator: "answered", value: null, points: 10, reason: "" }])} className="btn btn-ghost btn-sm" disabled={!fields.length}><Plus size={14} /> Add rule</button>
      <div className="grid grid-cols-2 gap-3 border-t border-line pt-3">
        <label className="block"><span className="text-sm font-semibold">Hot lead at</span><input type="number" min={0} value={hot} onChange={(e) => setHot(Number(e.target.value) || 0)} className="input mt-1.5" /></label>
        <label className="block"><span className="text-sm font-semibold">Warm lead at</span><input type="number" min={0} value={warm} onChange={(e) => setWarm(Number(e.target.value) || 0)} className="input mt-1.5" /></label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save scoring"}</button>
        {state?.ok && <span role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-strong"><CircleCheck size={16} /> {state.ok}</span>}
        {state?.error && <span role="alert" className="text-sm font-semibold text-failed">{state.error}</span>}
      </div>
    </form>
  );
}
