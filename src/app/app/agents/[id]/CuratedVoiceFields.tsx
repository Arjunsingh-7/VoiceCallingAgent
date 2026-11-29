"use client";

import { useState } from "react";
import Link from "@/components/PortalLink";
import type { CuratedVoice } from "@/lib/white-label";

/**
 * The customer's voice picker: friendly voice names only (the platform decides which engine speaks them).
 * Posts `voice` = "provider:voiceId" from the curated list; the server re-checks it against that list.
 */
export function CuratedVoiceFields({ voices, initial }: { voices: CuratedVoice[]; initial: { value: string; custom: boolean; speed: number; backgroundSound: string } }) {
  const [value, setValue] = useState(initial.custom ? "" : initial.value);
  const [speed, setSpeed] = useState(initial.speed);
  const natural = voices.filter((v) => v.group === "natural");
  const standard = voices.filter((v) => v.group === "standard");
  const picked = voices.find((v) => v.value === value);
  const adjustable = picked?.group === "standard";

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block sm:col-span-2">
        <span className="text-sm font-semibold">Voice</span>
        <select name="voice" value={value} onChange={(e) => setValue(e.target.value)} className="input mt-1.5">
          {initial.custom && <option value="">Custom voice (set up by our team) — keep it</option>}
          <optgroup label="Natural voices · most human">
            {natural.map((v) => <option key={v.value} value={v.value}>{v.name} — {v.description}</option>)}
          </optgroup>
          <optgroup label="Studio voices · very clear">
            {standard.map((v) => <option key={v.value} value={v.value}>{v.name} — {v.description}</option>)}
          </optgroup>
        </select>
        <span className="mt-1 block text-xs text-muted">
          Listen to every voice in <Link href="/app/voice-studio" className="font-semibold text-primary underline">Voice Studio</Link>. Need a special voice or language? Our team can set it up for you.
        </span>
      </label>

      {adjustable ? (
        <label className="block">
          <span className="text-sm font-semibold">Speaking speed: {speed.toFixed(2)}×</span>
          <input type="range" name="voiceSpeed" min={0.8} max={1.2} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="mt-3 w-full accent-[var(--color-primary)]" />
          <span className="mt-1 block text-xs text-muted">1.00 is natural; 0.95 sounds calmer for Hindi on phone lines.</span>
        </label>
      ) : (
        <input type="hidden" name="voiceSpeed" value={initial.custom && !value ? initial.speed : 1} />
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
