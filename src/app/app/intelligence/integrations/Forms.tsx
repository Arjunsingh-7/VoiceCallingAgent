"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { useState } from "react";
import { CircleCheck, Copy, FlaskConical, RefreshCw } from "lucide-react";
import { AUTOMATION_EVENTS, type AutomationEvent } from "@/lib/intel/types";
import { loadWorksheetsAction, saveSheetsAction, saveWebhookAction, testIntegrationAction, type IntegrationState } from "./actions";

const EVENT_LABEL: Record<AutomationEvent, string> = {
  "call.started": "Call started (answered)",
  "call.completed": "Call completed",
  "call.failed": "Call failed / not answered",
  "answer.extracted": "Answer extracted (live)",
  "answer.verified": "Answer verified",
  "conversation.answer.extracted": "Answer extracted (legacy name)",
  "conversation.verified": "Conversation verified (legacy name)",
  "lead.qualified": "Lead qualified",
  "lead.followup_required": "Follow-up required",
  "appointment.booked": "Appointment booked",
  "consultation.requested": "Consultation booked (name + mobile)",
  "export.requested": "Export requested",
};

function Status({ state }: { state: IntegrationState }) {
  if (state?.ok) return <span role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-strong"><CircleCheck size={16} /> {state.ok}</span>;
  if (state?.error) return <span role="alert" className="text-sm font-semibold text-failed">{state.error}</span>;
  return null;
}

function Events({ selected }: { selected: AutomationEvent[] }) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold">Send on these events</legend>
      <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {AUTOMATION_EVENTS.map((e) => (
          <label key={e} className="flex items-center gap-2 text-sm"><input type="checkbox" name="events" value={e} defaultChecked={selected.includes(e)} /> {EVENT_LABEL[e]} <code className="text-[0.7rem] text-muted">{e}</code></label>
        ))}
      </div>
    </fieldset>
  );
}

/** n8n / webhook: URL, events, optional payload mapping; the signing secret is shown once after saving. */
export function WebhookForm({ initial }: { initial?: { id: string; name: string; events: AutomationEvent[]; mapping: Record<string, string>; active: boolean; host: string } }) {
  const [state, action, pending] = useActionState(saveWebhookAction, undefined);
  const [copied, setCopied] = useState(false);
  return (
    <form action={action} className="space-y-4">
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block"><span className="text-sm font-semibold">Name</span><input name="name" defaultValue={initial?.name ?? "n8n workflow"} required maxLength={80} className="input mt-1.5" /></label>
        <label className="block"><span className="text-sm font-semibold">Webhook URL</span><input name="url" type="url" required placeholder={initial ? `Paste the URL again (currently ${initial.host})` : "https://your-n8n.app/webhook/…"} className="input mt-1.5" /></label>
      </div>
      <Events selected={initial?.events ?? ["call.completed", "lead.qualified"]} />
      <label className="block">
        <span className="text-sm font-semibold">Payload mapping <span className="font-normal text-muted">(optional JSON: output field → path in the event)</span></span>
        <textarea name="mapping" rows={3} defaultValue={initial && Object.keys(initial.mapping).length ? JSON.stringify(initial.mapping, null, 2) : ""} placeholder={'{\n  "phone": "data.contact.phone",\n  "lead": "data.leadStatus"\n}'} className="input mt-1.5 font-mono text-[0.8rem]" />
      </label>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked={initial?.active ?? true} /> Active</label>
        {initial && <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="rotateSecret" /> Rotate signing secret</label>}
      </div>
      <div className="flex flex-wrap items-center gap-3"><button className="btn" disabled={pending}>{pending ? "Saving…" : initial ? "Save changes" : "Add webhook"}</button><Status state={state} /></div>
      {state?.secret && (
        <div role="status" className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm">
          <p className="font-semibold text-warning">Signing secret — shown once. Add it to n8n to check the X-MultiVoice-Signature header.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-card px-2.5 py-1.5 font-mono text-xs ring-1 ring-line">{state.secret}</code>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { void navigator.clipboard?.writeText(state.secret!); setCopied(true); }}><Copy size={13} /> {copied ? "Copied" : "Copy"}</button>
          </div>
        </div>
      )}
    </form>
  );
}

/** Google Sheets: sheet, worksheet (loaded from Google), columns and events. */
export function SheetsForm({ columns, oauthAvailable, serviceAccount, initial }: {
  columns: { key: string; label: string }[];
  oauthAvailable: boolean;
  serviceAccount: string | null;
  initial?: { id: string; name: string; auth: "service_account" | "oauth"; spreadsheetId: string; worksheet: string; columns: string[]; events: AutomationEvent[]; active: boolean };
}) {
  const [state, action, pending] = useActionState(saveSheetsAction, undefined);
  const [wsState, loadWs, wsPending] = useActionState(loadWorksheetsAction, undefined);
  const [auth, setAuth] = useState<"service_account" | "oauth">(initial?.auth ?? (serviceAccount ? "service_account" : "oauth"));
  const [sheet, setSheet] = useState(initial?.spreadsheetId ?? "");
  const worksheets = wsState?.worksheets ?? (initial ? [initial.worksheet] : []);
  const chosen = new Set(initial?.columns ?? ["call_id", "date", "customer_name", "phone", "agent", "lead_status", "lead_score", ...columns.filter((c) => c.key.startsWith("q_")).map((c) => c.key)]);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block"><span className="text-sm font-semibold">Connection</span>
          <select value={auth} onChange={(e) => setAuth(e.target.value as typeof auth)} className="input mt-1.5">
            {serviceAccount && <option value="service_account">Share the sheet with MultiVoice (service account)</option>}
            {oauthAvailable && <option value="oauth">My Google account (Connect with Google)</option>}
          </select>
        </label>
        <label className="block"><span className="text-sm font-semibold">Spreadsheet link or ID</span><input value={sheet} onChange={(e) => setSheet(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" className="input mt-1.5" /></label>
      </div>
      {auth === "service_account" && serviceAccount && <p className="text-xs text-muted">In Google Sheets press Share and add <code className="rounded bg-subtle px-1">{serviceAccount}</code> as an Editor.</p>}
      <form action={loadWs} className="flex flex-wrap items-center gap-2">
        {initial && <input type="hidden" name="id" value={initial.id} />}
        <input type="hidden" name="auth" value={auth} />
        <input type="hidden" name="spreadsheet" value={sheet} />
        <button className="btn btn-ghost btn-sm" disabled={wsPending || sheet.length < 5}><RefreshCw size={13} /> {wsPending ? "Checking…" : "Load worksheets"}</button>
        <Status state={wsState} />
      </form>
      <form action={action} className="space-y-4">
        {initial && <input type="hidden" name="id" value={initial.id} />}
        <input type="hidden" name="auth" value={auth} />
        <input type="hidden" name="spreadsheet" value={sheet} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block"><span className="text-sm font-semibold">Name</span><input name="name" defaultValue={initial?.name ?? "Google Sheets"} required maxLength={80} className="input mt-1.5" /></label>
          <label className="block"><span className="text-sm font-semibold">Worksheet</span>
            <select name="worksheet" defaultValue={initial?.worksheet} key={worksheets.join("|")} className="input mt-1.5" required>
              {worksheets.length ? worksheets.map((w) => <option key={w} value={w}>{w}</option>) : <option value="">Load worksheets first</option>}
            </select>
          </label>
        </div>
        <fieldset>
          <legend className="text-sm font-semibold">Columns (written in this order; Call ID keeps rows unique)</legend>
          <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {columns.map((c) => <label key={c.key} className="flex items-center gap-2 text-sm"><input type="checkbox" name="columns" value={c.key} defaultChecked={chosen.has(c.key)} /> {c.label}</label>)}
          </div>
        </fieldset>
        <Events selected={initial?.events ?? ["call.completed", "conversation.verified"]} />
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked={initial?.active ?? true} /> Active</label>
        <div className="flex flex-wrap items-center gap-3"><button className="btn" disabled={pending}>{pending ? "Saving…" : initial ? "Save changes" : "Add Google Sheet"}</button><Status state={state} /></div>
      </form>
    </div>
  );
}

export function TestButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState(testIntegrationAction, undefined);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <button className="btn btn-ghost btn-sm" disabled={pending}><FlaskConical size={13} /> {pending ? "Testing…" : "Test"}</button>
      <Status state={state} />
    </form>
  );
}
