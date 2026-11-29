"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/util";
import { ActionForm } from "../_components/ActionForm";
import { addNumber } from "./actions";

type Provider = "twilio" | "vonage" | "telnyx" | "sip" | "vapi";

const PROVIDERS: { id: Provider; name: string; note: string }[] = [
  { id: "twilio", name: "Twilio", note: "Inbound + outbound. Free trial credit; numbers from about $1/month." },
  { id: "vonage", name: "Vonage", note: "Inbound + outbound. Uses your Vonage API key and secret." },
  { id: "telnyx", name: "Telnyx", note: "Inbound + outbound. Uses your Telnyx API key." },
  { id: "sip", name: "SIP trunk", note: "Plivo, Exotel, Tata Smartflo or any SIP provider (good for Indian numbers)." },
  { id: "vapi", name: "Free Vapi number", note: "Free for testing. US numbers only, inbound calls only (no outbound)." },
];

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block">
    <span className="text-sm font-semibold">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
  </label>
);

/** Add a number on any carrier. Secrets go to the server once, are encrypted, and are never shown again. */
export function AddNumberForm({ agents, keys }: { agents: { id: number; name: string; connected: boolean }[]; keys: { vonage: boolean; telnyx: boolean } }) {
  const [provider, setProvider] = useState<Provider>("twilio");
  const chosen = PROVIDERS.find((p) => p.id === provider)!;
  const connected = agents.filter((a) => a.connected);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {PROVIDERS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setProvider(p.id)}
            aria-pressed={provider === p.id}
            className={cn("rounded-xl border px-3 py-2.5 text-left text-[0.8rem] font-bold transition-colors", provider === p.id ? "border-primary bg-primary-soft text-primary ring-2 ring-primary/20" : "border-line bg-card text-ink-2 hover:border-ink/15")}
          >
            {p.name}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">{chosen.note}</p>

      {!connected.length ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-800 ring-1 ring-amber-600/15">
          Connect an agent to Vapi first (open an agent and press Connect / update Vapi). A number needs an agent to answer it.
        </p>
      ) : (
        <ActionForm key={provider} action={addNumber} submit="Add number" pendingText="Connecting…" icon={<Plus size={16} />} resetOnOk>
          <input type="hidden" name="provider" value={provider} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Answered by agent">
              <select name="agentId" className="input mt-1.5" defaultValue={connected[0].id}>
                {connected.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="Label (optional)">
              <input name="label" maxLength={80} placeholder="Sales line" className="input mt-1.5" />
            </Field>

            {provider === "vapi" ? (
              <Field label="US area code" hint="Vapi gives you a free US number in this area, e.g. 415 or 646.">
                <input name="areaCode" inputMode="numeric" pattern="\d{3}" maxLength={3} required placeholder="415" className="input mt-1.5" />
              </Field>
            ) : (
              <Field label="Phone number" hint={provider === "sip" ? "As your SIP provider gives it. Leave out + if they dial without it." : "International format, e.g. +919876543210"}>
                <input name="number" required maxLength={20} placeholder="+919876543210" className="input mt-1.5" autoComplete="off" />
              </Field>
            )}

            {provider === "twilio" && (
              <>
                <Field label="Twilio Account SID" hint="Twilio Console → Account info">
                  <input name="twilioAccountSid" required placeholder="AC…" className="input mt-1.5 font-mono" autoComplete="off" />
                </Field>
                <Field label="Twilio Auth Token" hint="Stored encrypted; never shown again.">
                  <input name="twilioAuthToken" type="password" required className="input mt-1.5" autoComplete="new-password" />
                </Field>
              </>
            )}

            {provider === "vonage" && (
              <>
                <Field label="Vonage API key" hint={keys.vonage ? "Leave blank to use the key saved on Connections." : "Or save it once on the Connections page."}>
                  <input name="apiKey" className="input mt-1.5" autoComplete="off" required={!keys.vonage} />
                </Field>
                <Field label="Vonage API secret">
                  <input name="apiSecret" type="password" className="input mt-1.5" autoComplete="new-password" required={!keys.vonage} />
                </Field>
              </>
            )}

            {provider === "telnyx" && (
              <Field label="Telnyx API key" hint={keys.telnyx ? "Leave blank to use the key saved on Connections." : "Or save it once on the Connections page."}>
                <input name="apiKey" type="password" className="input mt-1.5" autoComplete="new-password" required={!keys.telnyx} />
              </Field>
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
                <Field label="SIP gateway host or IP" hint="From your provider's SIP trunk settings, e.g. sip.example.com">
                  <input name="gateway" required placeholder="sip.example.com" className="input mt-1.5 font-mono" autoComplete="off" />
                </Field>
                <Field label="SIP username (optional)">
                  <input name="username" className="input mt-1.5" autoComplete="off" />
                </Field>
                <Field label="SIP password (optional)">
                  <input name="password" type="password" className="input mt-1.5" autoComplete="new-password" />
                </Field>
                <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2">
                  <input type="checkbox" name="inbound" defaultChecked /> Receive inbound calls on this trunk
                  <span className="font-normal text-muted">(point the trunk&apos;s inbound route to Vapi&apos;s SIP address)</span>
                </label>
              </>
            )}
          </div>
        </ActionForm>
      )}
    </div>
  );
}
