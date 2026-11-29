"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { CheckCircle2, PlugZap } from "lucide-react";
import { connectVapi } from "../actions";
import { connectAgent } from "../agents/actions";

/**
 * One click: the shared tools plus, for every agent (or only `agentId`), its assistant (industry prompt +
 * clear voice) and its Twilio numbers, in this account's own Vapi.
 */
export function ConnectVapi({ disabled, agentId, label, disabledHint }: { disabled: boolean; agentId?: number; label?: string; disabledHint?: string }) {
  const [state, run, pending] = useActionState(agentId ? connectAgent : connectVapi, undefined);
  return (
    <div>
      <form action={run}>
        {agentId && <input type="hidden" name="id" value={agentId} />}
        <button type="submit" disabled={pending || disabled} className="btn">
          <PlugZap size={16} /> {pending ? (label ? "Working…" : "Connecting…") : label ?? "Connect / update Vapi"}
        </button>
      </form>
      {disabled && <p className="mt-2 text-xs text-muted">{disabledHint ?? "Save the Vapi private key on the Connections page first."}</p>}
      {state?.error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700 ring-1 ring-rose-600/15">{state.error}</p>}
      {state?.log && (
        <ul role="status" className="mt-3 space-y-1.5 rounded-xl bg-emerald-50/80 px-3 py-2.5 text-sm text-emerald-900 ring-1 ring-emerald-600/15">
          {state.log.map((l) => <li key={l} className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0" /> {l}</li>)}
        </ul>
      )}
    </div>
  );
}
