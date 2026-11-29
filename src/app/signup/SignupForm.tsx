"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { signup } from "../actions";

/** After the account is created, `onCreated` turns the card to "Sign in" (no automatic sign-in). */
export function SignupForm({ industries, initial, onCreated }: { industries: string[]; initial?: string; onCreated: (email: string, message: string) => void }) {
  const [state, action, pending] = useActionState(signup, undefined);
  // Coming from a solution page (?industry=…) pre-selects that agent in the welcome step; otherwise it is chosen there.
  const industry = industries.includes(initial ?? "") ? initial! : "";
  const [tz, setTz] = useState("");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    try {
      setTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
    } catch {
      /* keep default */
    }
  }, []);
  useEffect(() => {
    if (state?.created && state.email) {
      form.current?.reset();
      onCreated(state.email, state.ok ?? "Account created. Sign in to continue.");
    }
  }, [state, onCreated]);
  const error = state?.created ? undefined : state?.error;
  return (
    <form ref={form} action={action} className="space-y-4">
      {industry && <input type="hidden" name="industry" value={industry} />}
      <input type="hidden" name="timezone" value={tz} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="company" className="text-sm font-semibold">Company name</label>
          <input id="company" name="company" required maxLength={120} autoComplete="organization" className="input mt-1.5 h-12" />
        </div>
        <div>
          <label htmlFor="name" className="text-sm font-semibold">Your name</label>
          <input id="name" name="name" required maxLength={120} autoComplete="name" className="input mt-1.5 h-12" />
        </div>
        <div>
          <label htmlFor="signup-email" className="text-sm font-semibold">Work email</label>
          <input id="signup-email" name="email" type="email" required maxLength={160} autoComplete="email" defaultValue={error ? state?.email : undefined} key={error ? state?.email : "e"} className="input mt-1.5 h-12" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="signup-password" className="text-sm font-semibold">Password</label>
          <input id="signup-password" name="password" type="password" required minLength={12} autoComplete="new-password" placeholder="At least 12 characters" className="input mt-1.5 h-12" />
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm text-ink-2">
        <input type="checkbox" name="terms" required className="mt-0.5" /> I agree to use the agent only for calls my business is allowed to make, with the consent of the people called.
      </label>
      {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700 ring-1 ring-rose-600/15">{error}</p>}
      <button type="submit" disabled={pending} className="btn btn-lg w-full">
        {pending ? "Creating your workspace…" : <>Create my workspace <ArrowRight size={17} /></>}
      </button>
    </form>
  );
}
