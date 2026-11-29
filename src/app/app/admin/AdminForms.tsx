"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { useState } from "react";
import { CircleCheck, Plus, RefreshCw } from "lucide-react";
import { cn } from "@/lib/util";
import { ActionForm } from "../_components/ActionForm";
import { activateAgents, addNumberFor, assignModel } from "./actions";

type Option = { id: string; label: string };

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block">
    <span className="text-sm font-semibold">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
  </label>
);

/** AI model (and optional default voice) for every agent of the workspace. Customers never see this choice. */
export function ModelForm({ orgId, providers, current, voices }: {
  orgId: number;
  providers: { id: string; label: string; models: Option[] }[];
  current: { provider: string; model: string; voiceId: string };
  voices: Option[];
}) {
  const [provider, setProvider] = useState(providers.some((p) => p.id === current.provider) ? current.provider : providers[0]?.id ?? "openai");
  const models = providers.find((p) => p.id === provider)?.models ?? [];
  return (
    <ActionForm action={assignModel} submit="Apply to all agents" pendingText="Applying…">
      <input type="hidden" name="orgId" value={orgId} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="AI provider">
          <select name="llmProvider" value={provider} onChange={(e) => setProvider(e.target.value)} className="input mt-1.5">
            {providers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </Field>
        <Field label="Model">
          <select key={provider} name="llmModel" defaultValue={models.some((m) => m.id === current.model) ? current.model : models[0]?.id} className="input mt-1.5">
            {models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </Field>
        <Field label="Voice (optional)" hint="Leave as is to keep each agent's own voice.">
          <select name="voiceId" defaultValue="" className="input mt-1.5">
            <option value="">Keep current voices</option>
            {voices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
        </Field>
      </div>
    </ActionForm>
  );
}

/** Builds / updates the workspace's assistants, tools and numbers at the voice platform, and shows the log. */
export function ActivateAgentsButton({ orgId }: { orgId: number }) {
  const [state, action, pending] = useActionState(activateAgents, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="orgId" value={orgId} />
      <button type="submit" disabled={pending} className="btn btn-sm"><RefreshCw size={15} className={pending ? "animate-spin" : ""} /> {pending ? "Activating…" : "Activate agents"}</button>
      {state?.ok && <p role="status" className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700"><CircleCheck size={16} /> {state.ok}</p>}
      {state?.error && <p role="alert" className="mt-2 text-sm font-semibold text-rose-700">{state.error}</p>}
      {state?.log && state.log.length > 0 && (
        <ul className="mt-2 space-y-1 rounded-lg bg-canvas p-3 text-xs text-ink-2">
          {state.log.map((l, i) => <li key={i}>• {l}</li>)}
        </ul>
      )}
    </form>
  );
}

type Provider = "twilio" | "vonage" | "telnyx" | "sip" | "vapi";
const PROVIDERS: { id: Provider; name: string }[] = [
  { id: "sip", name: "SIP trunk (Exotel / Plivo / Tata)" },
  { id: "twilio", name: "Twilio" },
  { id: "vonage", name: "Vonage" },
  { id: "telnyx", name: "Telnyx" },
  { id: "vapi", name: "Free US number" },
];

/** Assign a number to a customer workspace. Carrier secrets are encrypted on save and never shown again. */
export function AdminNumberForm({ orgId, agents }: { orgId: number; agents: { id: number; name: string; connected: boolean }[] }) {
  const [provider, setProvider] = useState<Provider>("sip");
  const connected = agents.filter((a) => a.connected);
  if (!connected.length) {
    return <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-800 ring-1 ring-amber-600/15">Activate the workspace&apos;s agents first (button above): a number needs a live agent to answer it.</p>;
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {PROVIDERS.map((p) => (
          <button key={p.id} type="button" onClick={() => setProvider(p.id)} aria-pressed={provider === p.id}
            className={cn("rounded-lg border px-3 py-1.5 text-[0.8rem] font-semibold transition-colors", provider === p.id ? "border-primary bg-primary-soft text-primary" : "border-line bg-card text-ink-2 hover:border-ink/15")}>
            {p.name}
          </button>
        ))}
      </div>
      <ActionForm key={provider} action={addNumberFor} submit="Assign number" pendingText="Connecting…" icon={<Plus size={16} />} resetOnOk>
        <input type="hidden" name="orgId" value={orgId} />
        <input type="hidden" name="provider" value={provider} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Answered by agent">
            <select name="agentId" className="input mt-1.5" defaultValue={connected[0].id}>
              {connected.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label="Label (optional)"><input name="label" maxLength={80} placeholder="Sales line" className="input mt-1.5" /></Field>
          {provider === "vapi" ? (
            <Field label="US area code"><input name="areaCode" inputMode="numeric" pattern="\d{3}" maxLength={3} required placeholder="415" className="input mt-1.5" /></Field>
          ) : (
            <Field label="Phone number" hint={provider === "sip" ? "As the SIP provider dials it (+ optional)." : "International format, e.g. +919876543210"}>
              <input name="number" required maxLength={20} placeholder="+919876543210" className="input mt-1.5" autoComplete="off" />
            </Field>
          )}
          {provider === "twilio" && (
            <>
              <Field label="Twilio Account SID"><input name="twilioAccountSid" required placeholder="AC…" className="input mt-1.5 font-mono" autoComplete="off" /></Field>
              <Field label="Twilio Auth Token"><input name="twilioAuthToken" type="password" required className="input mt-1.5" autoComplete="new-password" /></Field>
            </>
          )}
          {provider === "vonage" && (
            <>
              <Field label="Vonage API key" hint="Blank = the platform key on Provider Keys."><input name="apiKey" className="input mt-1.5" autoComplete="off" /></Field>
              <Field label="Vonage API secret"><input name="apiSecret" type="password" className="input mt-1.5" autoComplete="new-password" /></Field>
            </>
          )}
          {provider === "telnyx" && (
            <Field label="Telnyx API key" hint="Blank = the platform key on Provider Keys."><input name="apiKey" type="password" className="input mt-1.5" autoComplete="new-password" /></Field>
          )}
          {provider === "sip" && (
            <>
              <Field label="SIP provider">
                <select name="carrier" className="input mt-1.5" defaultValue="exotel">
                  <option value="exotel">Exotel</option>
                  <option value="tata-smartflo">Tata Smartflo</option>
                  <option value="plivo">Plivo</option>
                  <option value="other">Other SIP trunk</option>
                </select>
              </Field>
              <Field label="SIP gateway host or IP"><input name="gateway" required placeholder="sip.example.com" className="input mt-1.5 font-mono" autoComplete="off" /></Field>
              <Field label="SIP username (optional)"><input name="username" className="input mt-1.5" autoComplete="off" /></Field>
              <Field label="SIP password (optional)"><input name="password" type="password" className="input mt-1.5" autoComplete="new-password" /></Field>
              <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" name="inbound" defaultChecked /> Receive inbound calls on this trunk</label>
            </>
          )}
        </div>
      </ActionForm>
    </div>
  );
}
