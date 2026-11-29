"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { useState } from "react";
import { Plus } from "lucide-react";
import { industryIcon } from "@/components/industry-icons";
import { cn } from "@/lib/util";
import { createAgent } from "./actions";

/** Pick an industry template, name the agent, create it (with that industry's starter FAQ). */
export function NewAgentForm({ industries }: { industries: { id: string; name: string; tagline: string; agentName: string }[] }) {
  const [state, action, pending] = useActionState(createAgent, undefined);
  const [industry, setIndustry] = useState(industries[1]?.id ?? industries[0].id);
  const chosen = industries.find((i) => i.id === industry)!;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="industry" value={industry} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {industries.map((i) => {
          const Icon = industryIcon(i.id);
          const on = industry === i.id;
          return (
            <button
              key={i.id}
              type="button"
              onClick={() => setIndustry(i.id)}
              aria-pressed={on}
              className={cn("flex flex-col items-start gap-1.5 rounded-xl border px-3 py-3 text-left transition-colors", on ? "border-primary bg-primary-soft ring-2 ring-primary/20" : "border-line bg-card hover:border-ink/15")}
            >
              <Icon size={18} className={on ? "text-primary" : "text-muted"} />
              <span className={cn("text-[0.8rem] font-bold", on ? "text-primary" : "text-ink-2")}>{i.name}</span>
              <span className="text-[0.7rem] text-muted">Agent: {i.agentName}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted">{chosen.tagline}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-[14rem] flex-1">
          <span className="text-sm font-semibold">Label</span>
          <input name="name" maxLength={80} placeholder={`${chosen.name} desk`} className="input mt-1.5" />
        </label>
        <label className="flex items-center gap-2 pb-2.5 text-sm font-semibold">
          <input type="checkbox" name="starterFaq" defaultChecked /> Add the starter FAQ
        </label>
        <button className="btn" disabled={pending}><Plus size={16} /> {pending ? "Creating…" : "Create agent"}</button>
      </div>
      {state?.error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700 ring-1 ring-rose-600/15">{state.error}</p>}
    </form>
  );
}
