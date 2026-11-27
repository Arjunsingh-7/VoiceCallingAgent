"use client";

import { useActionState, useState } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { AGENT_LANGUAGES, INDUSTRIES, INDUSTRY_META, LANGUAGE_META } from "@/lib/industries";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { signup } from "../actions";

export function SignupForm({ isFirstUser }: { isFirstUser: boolean }) {
  const [state, action, pending] = useActionState(signup, undefined);
  const [show, setShow] = useState(false);

  return (
    <form action={action} className="mt-5 space-y-3.5">
      <div>
        <label htmlFor="name" className="text-sm font-semibold">Full name</label>
        <input id="name" name="name" type="text" required placeholder="Alex Sharma" defaultValue={state?.name} className="input mt-1 h-11" />
      </div>
      <div>
        <label htmlFor="email" className="text-sm font-semibold">Work email</label>
        <input id="email" name="email" type="email" autoComplete="email" required placeholder="you@company.com" defaultValue={state?.email} className="input mt-1 h-11" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="industry" className="text-sm font-semibold">Industry preset</label>
          <select id="industry" name="industry" defaultValue={state?.industry ?? "GENERAL"} className="input mt-1 h-11 text-sm">
            {INDUSTRIES.map((k) => (
              <option key={k} value={k}>{INDUSTRY_META[k].label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="agentLanguage" className="text-sm font-semibold">Voice language</label>
          <select id="agentLanguage" name="agentLanguage" defaultValue={state?.agentLanguage ?? "AUTO"} className="input mt-1 h-11 text-sm">
            {AGENT_LANGUAGES.map((k) => (
              <option key={k} value={k}>{LANGUAGE_META[k].label}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-semibold">Password</label>
        <div className="relative mt-1">
          <input
            id="password"
            name="password"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
            className="input h-11 pr-10"
          />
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
        {pending ? "Creating workspace…" : <>{isFirstUser ? "Create Super Admin & Start" : "Create account"} <ArrowRight size={17} /></>}
      </button>
    </form>
  );
}
