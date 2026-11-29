"use client";

import { useState } from "react";
import Link from "@/components/PortalLink";

type Option = { id: string; label: string };

/**
 * Voice picker. Most human first: Vapi's Indian-accented voices (Naina / Sagar), ElevenLabs, Cartesia,
 * Sarvam's Indian voices (through this app, with the workspace's Sarvam key), then the clear but less
 * natural Azure voices.
 */
export function VoiceFields({
  providers, vapiVoices, azureVoices, elevenModels, cartesiaModels, sarvamSpeakers = [], sarvamModels = [], sarvamReady = false, initial,
}: {
  providers: Option[];
  vapiVoices: Option[];
  azureVoices: Option[];
  elevenModels: Option[];
  cartesiaModels: Option[];
  sarvamSpeakers?: Option[];
  sarvamModels?: Option[];
  /** A Sarvam key is saved on the Connections page. */
  sarvamReady?: boolean;
  initial: { provider: string; voiceId: string; voiceModel: string | null; speed: number; backgroundSound: string };
}) {
  const [provider, setProvider] = useState(initial.provider);
  const [speed, setSpeed] = useState(initial.speed);
  const listed = (list: Option[]) => (list.some((p) => p.id === initial.voiceId) ? initial.voiceId : list[0].id);
  const custom = provider === "11labs" || provider === "cartesia";
  const models = provider === "11labs" ? elevenModels : provider === "cartesia" ? cartesiaModels : provider === "sarvam" && sarvamModels.length ? sarvamModels : null;
  const sarvamSpeed = provider === "sarvam";

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block sm:col-span-2">
        <span className="text-sm font-semibold">Voice type</span>
        <select name="voiceProvider" value={provider} onChange={(e) => setProvider(e.target.value)} className="input mt-1.5">
          {providers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </label>

      {provider === "vapi" && (
        <label className="block">
          <span className="text-sm font-semibold">Voice</span>
          <select name="voiceId" defaultValue={listed(vapiVoices)} className="input mt-1.5">
            {vapiVoices.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
      )}
      {provider === "azure" && (
        <label className="block">
          <span className="text-sm font-semibold">Voice</span>
          <select name="voiceId" defaultValue={listed(azureVoices)} className="input mt-1.5">
            {azureVoices.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
      )}
      {provider === "sarvam" && sarvamSpeakers.length > 0 && (
        <label className="block">
          <span className="text-sm font-semibold">Sarvam voice</span>
          <select name="voiceId" key="sarvam" defaultValue={listed(sarvamSpeakers)} className="input mt-1.5">
            {sarvamSpeakers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
          <span className={`mt-1 block text-xs ${sarvamReady ? "text-muted" : "font-semibold text-warning"}`}>
            {sarvamReady ? "Speaks Hindi, Hinglish and English (Indian accent). Listen in Voice Studio." : <>Save your Sarvam key in <Link href="/app/connections" className="underline">Connections</Link> first, or calls will have no voice.</>}
          </span>
        </label>
      )}
      {custom && (
        <label className="block">
          <span className="text-sm font-semibold">{provider === "11labs" ? "ElevenLabs voice id" : "Cartesia voice id"}</span>
          <input
            name="voiceId"
            key={provider}
            defaultValue={initial.provider === provider ? initial.voiceId : ""}
            required
            placeholder={provider === "11labs" ? "from elevenlabs.io → Voice Library" : "from play.cartesia.ai → Voices"}
            className="input mt-1.5 font-mono text-[0.8rem]"
          />
          <span className="mt-1 block text-xs text-muted">Pick an Indian / Hindi voice in the library and copy its id.</span>
        </label>
      )}

      {models ? (
        <label className="block">
          <span className="text-sm font-semibold">Model</span>
          <select name="voiceModel" key={provider} defaultValue={models.some((m) => m.id === initial.voiceModel) ? initial.voiceModel! : models[0].id} className="input mt-1.5">
            {models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
      ) : (
        <input type="hidden" name="voiceModel" value="" />
      )}

      {provider === "vapi" || provider === "cartesia" ? (
        <input type="hidden" name="voiceSpeed" value={1} />
      ) : (
        <label className="block">
          <span className="text-sm font-semibold">Speaking speed: {speed.toFixed(2)}×</span>
          <input type="range" name="voiceSpeed" min={sarvamSpeed ? 0.75 : 0.8} max={sarvamSpeed ? 1.5 : 1.2} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="mt-3 w-full accent-[var(--color-primary)]" />
          <span className="mt-1 block text-xs text-muted">1.00 is natural; 0.95 sounds calmer for Hindi on phone lines.</span>
        </label>
      )}

      <label className="block">
        <span className="text-sm font-semibold">Background on phone calls</span>
        <select name="backgroundSound" defaultValue={initial.backgroundSound === "off" ? "off" : "office"} className="input mt-1.5">
          <option value="office">Soft office ambience (feels like a real front desk)</option>
          <option value="off">Silence</option>
        </select>
      </label>
    </div>
  );
}
