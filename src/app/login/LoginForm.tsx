"use client";

import { useActionState, useState } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { login } from "../actions";

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  const [show, setShow] = useState(false);

  return (
    <form action={action} className="mt-6 space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <div>
        <label htmlFor="email" className="text-sm font-semibold">Work email</label>
        <input id="email" name="email" type="email" autoComplete="username" placeholder="you@company.com" required defaultValue={state?.email} key={state?.email ?? "email"} className="input mt-1.5 h-11" />
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-semibold">Password</label>
        <div className="relative mt-1.5">
          <input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" required autoFocus={Boolean(state?.email)} className="input h-11 pr-10" />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? "Hide password" : "Show password"}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
          >
            {show ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
      </div>
      {state?.error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700 ring-1 ring-rose-600/15">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn h-11 w-full rounded-xl text-[0.95rem]">
        {pending ? "Signing in…" : <>Sign in <ArrowRight size={17} /></>}
      </button>
    </form>
  );
}
