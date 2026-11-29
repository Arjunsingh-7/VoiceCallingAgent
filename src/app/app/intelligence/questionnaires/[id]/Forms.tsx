"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { CircleCheck } from "lucide-react";
import { assignAgentsAction, saveDetailsAction, type BuilderState } from "../actions";

function Status({ state }: { state: BuilderState }) {
  if (state?.ok) return <span role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-strong"><CircleCheck size={16} /> {state.ok}</span>;
  if (state?.error) return <span role="alert" className="text-sm font-semibold text-failed">{state.error}</span>;
  return null;
}

export function DetailsForm({ id, name, description, active }: { id: string; name: string; description: string | null; active: boolean }) {
  const [state, action, pending] = useActionState(saveDetailsAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <label className="block"><span className="text-sm font-semibold">Name</span><input name="name" defaultValue={name} required maxLength={120} className="input mt-1.5" /></label>
      <label className="block"><span className="text-sm font-semibold">Description</span><textarea name="description" defaultValue={description ?? ""} rows={2} maxLength={2000} className="input mt-1.5" /></label>
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked={active} /> Active (agents ask these questions)</label>
      <div className="flex flex-wrap items-center gap-3"><button className="btn btn-sm" disabled={pending}>{pending ? "Saving…" : "Save details"}</button><Status state={state} /></div>
    </form>
  );
}

export function AgentsForm({ id, agents }: { id: string; agents: { id: number; name: string; checked: boolean; other: string | null }[] }) {
  const [state, action, pending] = useActionState(assignAgentsAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      {agents.length ? (
        <fieldset>
          <legend className="sr-only">Agents that ask these questions</legend>
          <ul className="space-y-2">
            {agents.map((a) => (
              <li key={a.id}>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="agentId" value={a.id} defaultChecked={a.checked} className="mt-0.5" />
                  <span><span className="font-semibold text-ink">{a.name}</span>{a.other && !a.checked ? <span className="block text-xs text-muted">Currently uses “{a.other}” — checking moves it here.</span> : null}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : (
        <p className="text-sm text-muted">No agents yet. Create one on the Agents page.</p>
      )}
      <div className="flex flex-wrap items-center gap-3"><button className="btn btn-sm" disabled={pending || !agents.length}>{pending ? "Saving…" : "Save assignment"}</button><Status state={state} /></div>
    </form>
  );
}
