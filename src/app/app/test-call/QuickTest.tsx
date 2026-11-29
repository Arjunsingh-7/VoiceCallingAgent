"use client";

import { useRef, useState } from "react";
import { buildQuickAssistant, type QuickInputValue } from "./actions";
import { TestCall } from "./TestCall";

type Option = { id: string; label: string };

/**
 * Quick test without an agent: write a greeting and instructions, pick a language, voice and model, and talk
 * to it live in the browser. Nothing is saved and no tools run.
 */
export function QuickTest({
  publicKey, businessName, languages, voices, models,
}: { publicKey: string; businessName: string; languages: Option[]; voices: { group: string; options: Option[] }[]; models: string[] }) {
  const [form, setForm] = useState<QuickInputValue>({
    agentName: "Asha",
    greeting: `Hello, thank you for calling ${businessName}. This is Asha — how can I help you today?`,
    instructions:
      "You are a friendly front-desk assistant. Find out what the caller needs, answer briefly, and offer to book an appointment or a callback. Keep every reply to one or two short sentences.",
    language: "multi",
    voice: voices[0]?.options[0]?.id ?? "vapi:Naina",
    llmModel: (models[0] ?? "gpt-4o-mini") as QuickInputValue["llmModel"],
    knowledge: "",
  });
  const latest = useRef(form);
  latest.current = form;
  const set = <K extends keyof QuickInputValue>(k: K, v: QuickInputValue[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="space-y-4">
      <div className="glass rounded-xl p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="block">
            <span className="text-xs font-medium text-muted">Agent name</span>
            <input value={form.agentName} onChange={(e) => set("agentName", e.target.value)} maxLength={60} className="input mt-1 h-10" />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">Language</span>
            <select value={form.language} onChange={(e) => set("language", e.target.value)} className="input mt-1 h-10">
              {languages.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">Voice</span>
            <select value={form.voice} onChange={(e) => set("voice", e.target.value)} className="input mt-1 h-10">
              {voices.map((g) => (
                <optgroup key={g.group} label={g.group}>
                  {g.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">AI model</span>
            <select value={form.llmModel} onChange={(e) => set("llmModel", e.target.value as QuickInputValue["llmModel"])} className="input mt-1 h-10">
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="block sm:col-span-2 xl:col-span-4">
            <span className="text-xs font-medium text-muted">First sentence (greeting)</span>
            <input value={form.greeting} onChange={(e) => set("greeting", e.target.value)} maxLength={400} className="input mt-1 h-10" />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-muted">Instructions — what the agent should do</span>
            <textarea value={form.instructions} onChange={(e) => set("instructions", e.target.value)} maxLength={4000} rows={5} className="input mt-1" />
            <span className="mt-1 block text-right text-[0.7rem] text-muted">{form.instructions.length} / 4000</span>
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-muted">Facts it may use (optional) — prices, timings, FAQ</span>
            <textarea value={form.knowledge ?? ""} onChange={(e) => set("knowledge", e.target.value)} maxLength={12000} rows={5} placeholder={"## Opening hours\nMonday to Saturday, 10 am to 7 pm."} className="input mt-1 font-mono text-[0.8rem]" />
            <span className="mt-1 block text-right text-[0.7rem] text-muted">{(form.knowledge ?? "").length} / 12000</span>
          </label>
        </div>
        <p className="mt-2 text-xs text-muted">Changes apply the next time you press “Start live test”. Hindi and Hinglish work with Naina, Sagar and the Swara / Madhur voices.</p>
      </div>
      <TestCall
        publicKey={publicKey}
        prepare={() => buildQuickAssistant(latest.current)}
        variables={{ businessName, agentName: form.agentName, customerName: "", company: "", city: "", notes: "" }}
        title={`${form.agentName || "Test agent"} · quick test`}
        badge="Quick test · not saved"
      />
    </div>
  );
}
