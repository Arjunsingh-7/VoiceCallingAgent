"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { useState, useTransition } from "react";
import { CircleCheck, CircleX, FlaskConical, Trash2 } from "lucide-react";
import { runConnectionTest, saveConnection } from "./actions";

export type FieldView = {
  name: string;
  label: string;
  secret: boolean;
  placeholder?: string;
  /** Plain (non-secret) fields only: the saved value. Secrets are never sent to the browser. */
  value?: string;
  /** "Saved ••••ab12", "Using the platform's key", "Not added". */
  status: string;
  saved: boolean;
};

/** Key fields of one provider: Save (encrypted, write-only), Test (live check) and Remove. */
export function ConnectionForm({ id, label, fields, testable, removable }: { id: string; label: string; fields: FieldView[]; testable: boolean; removable: boolean }) {
  const [state, run, saving] = useActionState(saveConnection, undefined);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, startTest] = useTransition();

  return (
    <form action={run} className="space-y-3">
      <input type="hidden" name="connection" value={id} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {fields.map((f) => (
          <label key={f.name} className={fields.length === 1 ? "block sm:col-span-2" : "block"}>
            <span className="text-sm font-semibold">{f.label}</span>
            <input
              name={f.name}
              type={f.secret ? "password" : "text"}
              autoComplete="off"
              spellCheck={false}
              defaultValue={f.secret ? undefined : f.value}
              placeholder={f.secret ? (f.saved ? "Saved — paste a new key to replace" : f.placeholder ?? "Paste your key") : f.placeholder}
              className="input mt-1.5 font-mono text-[0.8rem]"
              aria-describedby={`${id}-${f.name}-status`}
            />
            <span id={`${id}-${f.name}-status`} className={`mt-1 block text-xs ${f.saved ? "text-connected" : "text-muted"}`}>{f.status}</span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={saving} className="btn btn-sm">{saving ? "Saving…" : "Save"}</button>
        {testable && (
          <button
            type="button"
            disabled={testing}
            onClick={() => startTest(async () => setTest(await runConnectionTest(id)))}
            className="btn btn-ghost btn-sm"
          >
            <FlaskConical size={14} /> {testing ? "Testing…" : "Test"}
          </button>
        )}
        {removable && (
          <button
            type="submit"
            name="intent"
            value="remove"
            disabled={saving}
            onClick={(e) => { if (!window.confirm(`Remove the saved ${label} keys from this workspace?`)) e.preventDefault(); }}
            className="btn btn-ghost btn-sm text-failed"
          >
            <Trash2 size={14} /> Remove
          </button>
        )}
      </div>
      {state?.ok && <p role="status" className="flex items-center gap-1.5 text-sm font-semibold text-connected"><CircleCheck size={15} /> {state.ok}</p>}
      {state?.error && <p role="alert" className="text-sm font-semibold text-failed">{state.error}</p>}
      {test && (
        <p role={test.ok ? "status" : "alert"} className={`flex items-start gap-1.5 text-sm font-semibold ${test.ok ? "text-connected" : "text-failed"}`}>
          {test.ok ? <CircleCheck size={15} className="mt-0.5 shrink-0" /> : <CircleX size={15} className="mt-0.5 shrink-0" />} {test.message}
        </p>
      )}
    </form>
  );
}
