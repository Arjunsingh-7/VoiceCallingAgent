"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { useMemo, useState } from "react";
import { CircleCheck, Plus, Trash2 } from "lucide-react";
import { CONDITION_OPERATORS, FIELD_TYPES, FIELD_TYPE_LABEL, type ConditionOperator, type FieldType, type FieldValidation } from "@/lib/intel/types";
import { saveFieldAction } from "../actions";

export type EditableField = {
  id?: string;
  key: string;
  label: string;
  prompt: string;
  type: FieldType;
  required: boolean;
  options: string[];
  validation: FieldValidation;
  conditions: { dependsOnKey: string; operator: ConditionOperator; value: string | null }[];
};

const OP_LABEL: Record<ConditionOperator, string> = { equals: "is", not_equals: "is not", contains: "contains", gt: "is more than", lt: "is less than", answered: "is answered" };
const CHOICE: FieldType[] = ["single_choice", "multiple_choice"];
const keyFrom = (label: string) => label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "q_$1").slice(0, 40) || "question";
const num = (v: string) => (v.trim() === "" ? undefined : Number(v));

/** Add or edit one question: type, required, options, validation and conditions on earlier questions. */
export function FieldEditor({ questionnaireId, initial, earlier, submitLabel = "Save question" }: { questionnaireId: string; initial?: EditableField; earlier: { key: string; label: string }[]; submitLabel?: string }) {
  const [state, action, pending] = useActionState(saveFieldAction, undefined);
  const [label, setLabel] = useState(initial?.label ?? "");
  const [key, setKey] = useState(initial?.key ?? "");
  const [keyTouched, setKeyTouched] = useState(Boolean(initial));
  const [prompt, setPrompt] = useState(initial?.prompt ?? "");
  const [type, setType] = useState<FieldType>(initial?.type ?? "short_text");
  const [required, setRequired] = useState(initial?.required ?? false);
  const [options, setOptions] = useState((initial?.options ?? []).join("\n"));
  const [v, setV] = useState<Record<string, string>>({
    min: initial?.validation.min?.toString() ?? "", max: initial?.validation.max?.toString() ?? "",
    minLength: initial?.validation.minLength?.toString() ?? "", maxLength: initial?.validation.maxLength?.toString() ?? "",
    pattern: initial?.validation.pattern ?? "", futureOnly: initial?.validation.futureOnly ? "1" : "",
  });
  const [conditions, setConditions] = useState(initial?.conditions ?? []);
  const effectiveKey = keyTouched ? key : keyFrom(label);

  const payload = useMemo(() => {
    const validation: FieldValidation = {};
    if (type === "number") {
      if (num(v.min) !== undefined) validation.min = num(v.min);
      if (num(v.max) !== undefined) validation.max = num(v.max);
    }
    if (["short_text", "long_text", "custom", "location"].includes(type)) {
      if (num(v.minLength) !== undefined) validation.minLength = num(v.minLength);
      if (num(v.maxLength) !== undefined) validation.maxLength = num(v.maxLength);
    }
    if (["short_text", "custom"].includes(type) && v.pattern.trim()) validation.pattern = v.pattern.trim();
    if (type === "date" && v.futureOnly) validation.futureOnly = true;
    return JSON.stringify({
      ...(initial?.id ? { id: initial.id } : {}),
      key: effectiveKey, label, prompt, type, required,
      options: CHOICE.includes(type) ? options.split("\n").map((o) => o.trim()).filter(Boolean) : [],
      validation,
      conditions: conditions.filter((c) => c.dependsOnKey),
    });
  }, [initial?.id, effectiveKey, label, prompt, type, required, options, v, conditions]);

  const fid = initial?.id ?? "new";
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={questionnaireId} />
      <input type="hidden" name="field" value={payload} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-semibold">Label</span>
          <input value={label} onChange={(e) => setLabel(e.target.value)} required maxLength={120} placeholder="e.g. Budget" className="input mt-1.5" />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Key</span>
          <input value={effectiveKey} onChange={(e) => { setKeyTouched(true); setKey(e.target.value.toLowerCase()); }} required maxLength={40} pattern="[a-z][a-z0-9_]{0,39}" className="input mt-1.5 font-mono text-[0.85rem]" aria-describedby={`key-hint-${fid}`} />
          <span id={`key-hint-${fid}`} className="mt-1 block text-xs text-muted">Column name in exports and Sheets (a–z, 0–9, _).</span>
        </label>
        <label className="block sm:col-span-2">
          <span className="text-sm font-semibold">What the agent asks</span>
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} required rows={2} maxLength={1000} placeholder="e.g. What budget do you have in mind for the property?" className="input mt-1.5" />
          <span className="mt-1 block text-xs text-muted">Write it the way it should be said. The agent may adapt it to Hindi or Hinglish.</span>
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Answer type</span>
          <select value={type} onChange={(e) => setType(e.target.value as FieldType)} className="input mt-1.5">
            {FIELD_TYPES.map((t) => <option key={t} value={t}>{FIELD_TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 self-end pb-3 text-sm font-semibold">
          <input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} /> Required — the agent must get an answer
        </label>
      </div>

      {CHOICE.includes(type) && (
        <label className="block">
          <span className="text-sm font-semibold">Options (one per line)</span>
          <textarea value={options} onChange={(e) => setOptions(e.target.value)} rows={4} placeholder={"Buy\nRent\nSell"} className="input mt-1.5" />
        </label>
      )}

      {type === "number" && (
        <div className="grid grid-cols-2 gap-4">
          <label className="block"><span className="text-sm font-semibold">Minimum</span><input type="number" value={v.min} onChange={(e) => setV({ ...v, min: e.target.value })} className="input mt-1.5" /></label>
          <label className="block"><span className="text-sm font-semibold">Maximum</span><input type="number" value={v.max} onChange={(e) => setV({ ...v, max: e.target.value })} className="input mt-1.5" /></label>
        </div>
      )}
      {["short_text", "long_text", "custom", "location"].includes(type) && (
        <div className="grid grid-cols-2 gap-4">
          <label className="block"><span className="text-sm font-semibold">Min length</span><input type="number" min={0} value={v.minLength} onChange={(e) => setV({ ...v, minLength: e.target.value })} className="input mt-1.5" /></label>
          <label className="block"><span className="text-sm font-semibold">Max length</span><input type="number" min={1} value={v.maxLength} onChange={(e) => setV({ ...v, maxLength: e.target.value })} className="input mt-1.5" /></label>
          {["short_text", "custom"].includes(type) && (
            <label className="col-span-2 block"><span className="text-sm font-semibold">Pattern (regular expression, optional)</span><input value={v.pattern} onChange={(e) => setV({ ...v, pattern: e.target.value })} placeholder="e.g. ^[A-Z]{5}[0-9]{4}[A-Z]$" className="input mt-1.5 font-mono text-[0.85rem]" /></label>
          )}
        </div>
      )}
      {type === "date" && (
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={Boolean(v.futureOnly)} onChange={(e) => setV({ ...v, futureOnly: e.target.checked ? "1" : "" })} /> Only future dates</label>
      )}

      <fieldset className="rounded-xl border border-line p-3">
        <legend className="px-1 text-sm font-semibold">Ask only when… <span className="font-normal text-muted">(optional)</span></legend>
        {conditions.map((c, i) => (
          <div key={i} className="mt-2 grid grid-cols-1 items-end gap-2 sm:grid-cols-[1fr_auto_1fr_auto]">
            <label className="block"><span className="sr-only">Earlier question</span>
              <select value={c.dependsOnKey} onChange={(e) => setConditions(conditions.map((x, j) => (j === i ? { ...x, dependsOnKey: e.target.value } : x)))} className="input">
                <option value="">Choose a question</option>
                {earlier.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </select>
            </label>
            <label className="block"><span className="sr-only">Operator</span>
              <select value={c.operator} onChange={(e) => setConditions(conditions.map((x, j) => (j === i ? { ...x, operator: e.target.value as ConditionOperator } : x)))} className="input">
                {CONDITION_OPERATORS.map((o) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
              </select>
            </label>
            <label className="block"><span className="sr-only">Value</span>
              <input value={c.value ?? ""} disabled={c.operator === "answered"} onChange={(e) => setConditions(conditions.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} placeholder="Value" className="input" />
            </label>
            <button type="button" onClick={() => setConditions(conditions.filter((_, j) => j !== i))} className="btn btn-ghost btn-sm" aria-label="Remove condition"><Trash2 size={14} /></button>
          </div>
        ))}
        {earlier.length ? (
          <button type="button" onClick={() => setConditions([...conditions, { dependsOnKey: "", operator: "equals", value: "" }])} className="btn btn-ghost btn-sm mt-3"><Plus size={14} /> Add condition</button>
        ) : (
          <p className="mt-1 text-xs text-muted">Conditions can only use questions that come earlier.</p>
        )}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={pending}>{pending ? "Saving…" : submitLabel}</button>
        {state?.ok && <span role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-strong"><CircleCheck size={16} /> {state.ok}</span>}
        {state?.error && <span role="alert" className="text-sm font-semibold text-failed">{state.error}</span>}
      </div>
    </form>
  );
}
