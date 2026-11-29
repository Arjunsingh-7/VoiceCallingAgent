"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import Link from "next/link";

import { ArrowRight, CheckCircle2 } from "lucide-react";
import { login } from "../actions";

/** `email` / `notice` come from the sign-up face after a new account was created. */
export function LoginForm({ next, email, notice }: { next?: string; email?: string; notice?: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  const prefill = state?.email ?? email ?? "";
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      {notice && !state?.error && (
        <p role="status" className="flex gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800 ring-1 ring-emerald-600/20">
          <CheckCircle2 size={17} className="mt-0.5 shrink-0" /> {notice}
        </p>
      )}
      <div>
        <label htmlFor="login-email" className="text-sm font-semibold">Work email</label>
        <input id="login-email" name="email" type="email" autoComplete="username" required defaultValue={prefill} key={prefill || "email"} className="input mt-1.5 h-12" />
      </div>
      <div>
        <div className="flex items-center justify-between">
          <label htmlFor="login-password" className="text-sm font-semibold">Password</label>
          <Link href="/forgot-password" className="text-xs font-semibold text-primary hover:underline">Forgot password?</Link>
        </div>
        <input id="login-password" name="password" type="password" autoComplete="current-password" required className="input mt-1.5 h-12" />
      </div>
      {state?.error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700 ring-1 ring-rose-600/15">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn btn-lg w-full">
        {pending ? "Signing in…" : <>Sign in <ArrowRight size={17} /></>}
      </button>
    </form>
  );
}
