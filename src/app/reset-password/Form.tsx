"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import Link from "next/link";

import { resetPassword } from "../actions";

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword, undefined);
  if (state?.ok) {
    return (
      <div className="mt-8 space-y-4">
        <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800 ring-1 ring-emerald-600/15">{state.ok}</p>
        <Link href="/login" className="btn btn-lg w-full">Sign in</Link>
      </div>
    );
  }
  return (
    <form action={action} className="mt-8 space-y-4">
      <input type="hidden" name="token" value={token} />
      <input name="password" type="password" required minLength={12} autoComplete="new-password" placeholder="New password (12+ characters)" className="input h-12" />
      <input name="confirm" type="password" required minLength={12} autoComplete="new-password" placeholder="Repeat new password" className="input h-12" />
      {state?.error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700 ring-1 ring-rose-600/15">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn btn-lg w-full">{pending ? "Saving…" : "Set new password"}</button>
    </form>
  );
}
