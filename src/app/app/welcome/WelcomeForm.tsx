"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { industryIcon } from "@/components/industry-icons";
import { cn } from "@/lib/util";
import { chooseFirstAgent } from "./actions";

type Choice = { id: string; name: string; tagline: string; agentName: string };

export function WelcomeForm({ industries, initial }: { industries: Choice[]; initial: string }) {
  const [state, action, pending] = useActionState(chooseFirstAgent, undefined);
  const [picked, setPicked] = useState(initial);
  return (
    <form action={action}>
      <input type="hidden" name="industry" value={picked} />
      <div role="radiogroup" aria-label="What should your first agent do?" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {industries.map((i) => {
          const Icon = industryIcon(i.id);
          const on = picked === i.id;
          return (
            <button key={i.id} type="button" role="radio" aria-checked={on} onClick={() => setPicked(i.id)}
              className={cn("relative flex items-start gap-3 rounded-xl border bg-card p-4 text-left transition-all", on ? "border-primary ring-2 ring-primary/25" : "border-line hover:border-ink/20")}>
              <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl", on ? "bg-primary text-on-primary" : "bg-primary-soft text-primary")}><Icon size={20} /></span>
              <span className="min-w-0">
                <span className="block font-bold text-ink">{i.name}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">{i.tagline}</span>
                <span className="mt-1.5 block text-xs font-semibold text-ink-2">Agent: {i.agentName}</span>
              </span>
              {on && <span className="absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full bg-primary text-on-primary"><Check size={12} strokeWidth={3} /></span>}
            </button>
          );
        })}
      </div>
      {state?.error && <p role="alert" className="mt-4 text-sm font-semibold text-rose-700">{state.error}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button className="btn btn-lg" disabled={pending || !picked}>{pending ? "Setting up…" : <>Create my agent <ArrowRight size={17} /></>}</button>
        <p className="text-sm text-muted">You can add agents for other industries any time on the Agents page.</p>
      </div>
    </form>
  );
}
