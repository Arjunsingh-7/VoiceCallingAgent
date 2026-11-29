"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { useState } from "react";
import { Copy, KeyRound } from "lucide-react";
import { createTokenAction } from "./actions";

export function TokenForm() {
  const [state, action, pending] = useActionState(createTokenAction, undefined);
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3">
      <form action={action} className="space-y-3">
        <label className="block"><span className="text-sm font-semibold">Name</span><input name="name" required maxLength={80} placeholder="e.g. n8n production" className="input mt-1.5" /></label>
        <fieldset>
          <legend className="text-sm font-semibold">Permissions</legend>
          <div className="mt-2 flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="scopes" value="read" defaultChecked /> Read (conversations, answers, exports)</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="scopes" value="write" /> Write (questionnaires)</label>
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn" disabled={pending}><KeyRound size={15} /> {pending ? "Creating…" : "Create token"}</button>
          {state?.error && <span role="alert" className="text-sm font-semibold text-failed">{state.error}</span>}
        </div>
      </form>
      {state?.token && (
        <div role="status" className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm">
          <p className="font-semibold text-warning">{state.ok}</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-card px-2.5 py-1.5 font-mono text-xs ring-1 ring-line">{state.token}</code>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { void navigator.clipboard?.writeText(state.token!); setCopied(true); }}><Copy size={13} /> {copied ? "Copied" : "Copy"}</button>
          </div>
          <p className="mt-2 text-xs text-warning">Store it in n8n credentials (Header Auth: <code>Authorization</code> = <code>Bearer …</code>). Never put it in a browser or a public repository.</p>
        </div>
      )}
    </div>
  );
}
