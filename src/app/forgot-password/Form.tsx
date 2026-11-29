"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { requestPasswordReset } from "../actions";

export function ForgotForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, undefined);
  return (
    <form action={action} className="mt-8 space-y-4">
      <div>
        <label htmlFor="email" className="text-sm font-semibold">Work email</label>
        <input id="email" name="email" type="email" required autoComplete="email" defaultValue={state?.email} className="input mt-1.5 h-12" />
      </div>
      {state?.ok && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800 ring-1 ring-emerald-600/15">{state.ok}</p>}
      {state?.error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700 ring-1 ring-rose-600/15">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn btn-lg w-full">{pending ? "Sending…" : "Send reset link"}</button>
    </form>
  );
}
