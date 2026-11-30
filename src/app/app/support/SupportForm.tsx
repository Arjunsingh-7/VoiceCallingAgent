"use client";

import { Send } from "lucide-react";
import { CATEGORY_LABEL, SUPPORT_CATEGORIES, SUPPORT_LIMITS } from "@/lib/support";
import { ActionForm } from "../_components/ActionForm";
import { openTicket } from "./actions";

const Field = ({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) => (
  <label className={`block ${className ?? ""}`}>
    <span className="text-sm font-semibold">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
  </label>
);

/** New support ticket. The form clears after a successful send; a failed send keeps what was typed. */
export function SupportForm({ defaultPath = "" }: { defaultPath?: string }) {
  return (
    <ActionForm action={openTicket} submit="Send to support" pendingText="Sending…" icon={<Send size={16} />} resetOnOk>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="What is it about?">
          <select name="category" required defaultValue="calls" className="input mt-1.5">
            {SUPPORT_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </Field>
        <Field label="Page where it happened (optional)" hint="A page of this app, e.g. /app/calls. Only the path is kept.">
          <input name="pagePath" defaultValue={defaultPath} maxLength={SUPPORT_LIMITS.pagePath} placeholder="/app/calls" className="input mt-1.5 font-mono" autoComplete="off" />
        </Field>
        <Field label="Subject" className="sm:col-span-2">
          <input name="subject" required minLength={3} maxLength={SUPPORT_LIMITS.subject} placeholder="Calls are not connecting since this morning" className="input mt-1.5" />
        </Field>
        <Field label="Describe the problem" hint="What did you do, what did you expect, and what happened instead? Please don't include passwords or card details." className="sm:col-span-2">
          <textarea name="message" required minLength={10} maxLength={SUPPORT_LIMITS.message} rows={6} className="input mt-1.5" />
        </Field>
      </div>
    </ActionForm>
  );
}
