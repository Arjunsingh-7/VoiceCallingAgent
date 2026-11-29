"use client";

import { useState } from "react";
import Link from "@/components/PortalLink";
import { LLM_PROVIDERS, LLM_PROVIDER_IDS, resolveLlm, type LlmProviderId } from "@/lib/ai/providers";

/**
 * The agent's AI model: provider (OpenAI, Claude, Gemini, Groq, OpenRouter, DeepSeek) and model.
 * `keyed` = providers this workspace saved its own key for (Connections); others run on Vapi's own access.
 */
export function LlmFields({ provider, model, keyed }: { provider: string; model: string; keyed: string[] }) {
  const start = resolveLlm(provider, model);
  const [p, setP] = useState<LlmProviderId>(start.provider);
  const [m, setM] = useState(start.model);
  const info = LLM_PROVIDERS[p];
  const listed = info.models.some((x) => x.id === m);

  const pick = (next: LlmProviderId) => {
    setP(next);
    setM(LLM_PROVIDERS[next].defaultModel);
  };

  return (
    <>
      <label className="block">
        <span className="text-sm font-semibold">AI provider</span>
        <select name="llmProvider" value={p} onChange={(e) => pick(e.target.value as LlmProviderId)} className="input mt-1.5">
          {LLM_PROVIDER_IDS.map((id) => (
            <option key={id} value={id}>{LLM_PROVIDERS[id].label}{keyed.includes(id) ? " · your key" : ""}</option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-muted">
          {info.blurb} {keyed.includes(p) ? "Uses your own key (sent to Vapi on Connect)." : <>Runs on Vapi&apos;s access unless you add your key in <Link href="/app/connections" className="font-semibold text-primary">Connections</Link>.</>}
        </span>
      </label>
      <label className="block">
        <span className="text-sm font-semibold">AI model</span>
        {info.anyModel ? (
          <>
            <input name="llmModel" value={m} onChange={(e) => setM(e.target.value)} list="openrouter-models" required maxLength={80} className="input mt-1.5 font-mono text-[0.8rem]" placeholder="provider/model, e.g. openai/gpt-4.1-mini" />
            <datalist id="openrouter-models">{info.models.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</datalist>
            <span className="mt-1 block text-xs text-muted">Any id from openrouter.ai/models; ids ending in “:free” cost nothing.</span>
          </>
        ) : (
          <>
            <select name="llmModel" value={listed ? m : info.defaultModel} onChange={(e) => setM(e.target.value)} className="input mt-1.5">
              {info.models.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
            <span className="mt-1 block text-xs text-muted">Faster models reply sooner on calls; the first option is recommended.</span>
          </>
        )}
      </label>
    </>
  );
}
