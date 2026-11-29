"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { useState } from "react";
import { FilePlus2, LayoutTemplate } from "lucide-react";
import { industryIcon } from "@/components/industry-icons";
import { cn } from "@/lib/util";
import { createFromTemplateAction, createQuestionnaireAction } from "./actions";

type Template = { id: string; name: string; industry: string; description: string; questions: number; saved?: boolean };

/** Start from a template (built-in or saved) or from a blank questionnaire. */
export function NewQuestionnaire({ templates }: { templates: Template[] }) {
  const [tState, fromTemplate, tPending] = useActionState(createFromTemplateAction, undefined);
  const [bState, blank, bPending] = useActionState(createQuestionnaireAction, undefined);
  const [picked, setPicked] = useState(templates[0]?.id ?? "");
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <form action={fromTemplate}>
        <input type="hidden" name="templateId" value={picked} />
        <p className="flex items-center gap-2 text-sm font-semibold"><LayoutTemplate size={16} className="text-primary" /> Start from a template</p>
        <div role="radiogroup" aria-label="Templates" className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {templates.map((t) => {
            const Icon = industryIcon(t.industry);
            const on = picked === t.id;
            return (
              <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => setPicked(t.id)}
                className={cn("flex items-start gap-3 rounded-xl border bg-card p-3 text-left transition-colors", on ? "border-primary bg-active" : "border-line hover:border-ink/20")}>
                <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", on ? "bg-primary text-on-primary" : "bg-primary-soft text-primary")}><Icon size={17} /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">{t.name}{t.saved ? <span className="ml-1.5 text-xs font-medium text-muted">(saved)</span> : null}</span>
                  <span className="block text-xs text-muted">{t.questions} questions · {t.description}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button className="btn" disabled={tPending || !picked}>{tPending ? "Creating…" : "Use this template"}</button>
          {tState?.error && <p role="alert" className="text-sm font-semibold text-failed">{tState.error}</p>}
        </div>
      </form>
      <form action={blank} className="rounded-xl border border-dashed border-line bg-canvas p-4">
        <p className="flex items-center gap-2 text-sm font-semibold"><FilePlus2 size={16} className="text-primary" /> Blank questionnaire</p>
        <label className="mt-3 block">
          <span className="text-xs font-semibold text-muted">Name</span>
          <input name="name" required maxLength={120} placeholder="e.g. Home-loan qualification" className="input mt-1" />
        </label>
        <label className="mt-3 block">
          <span className="text-xs font-semibold text-muted">Description (optional)</span>
          <textarea name="description" rows={2} maxLength={2000} className="input mt-1" />
        </label>
        <button className="btn btn-ghost mt-4 w-full" disabled={bPending}>{bPending ? "Creating…" : "Create blank"}</button>
        {bState?.error && <p role="alert" className="mt-2 text-sm font-semibold text-failed">{bState.error}</p>}
      </form>
    </div>
  );
}
