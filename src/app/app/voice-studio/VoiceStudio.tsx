"use client";

import { useFormAction as useActionState } from "@/lib/use-form-action";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/PortalLink";
import { Check, CircleCheck, Pause, Play, Sparkles } from "lucide-react";
import type Vapi from "@vapi-ai/web";
import type { AgentSettings } from "@/lib/agent-config";
import { cn } from "@/lib/util";
import { sarvamSample, saveVoice, startVoiceSample } from "./actions";

export type VoiceCard = { provider: string; voiceId: string; name: string; accent: string; gender: string; recommended: boolean };
type Model = { id: string; label: string };
type Current = { provider: string; voiceId: string; voiceModel: string | null };

const SAMPLE_SECONDS = 8;

/** The sample line in the agent's language (gender-neutral Hindi, so it fits every voice). */
function sampleLine(s: AgentSettings) {
  if (s.language === "en") return `Hi, thanks for calling ${s.businessName}, this is ${s.agentName}. How can I help you today?`;
  return `नमस्ते! ${s.businessName} में आपका स्वागत है, मेरा नाम ${s.agentName} है। बताइए, आज मैं आपकी क्या मदद करूँ?`;
}

/** Decorative waveform: muted bars, lime when this voice is selected or playing. */
function Wave({ active }: { active: boolean }) {
  const bars = [30, 55, 80, 45, 95, 60, 35, 70, 50, 85, 40, 65, 30, 75, 55, 45, 90, 50, 35, 60];
  return (
    <div aria-hidden className={cn("flex h-10 items-center gap-[3px]", active && "wave")}>
      {bars.map((h, i) => (
        <span key={i} className={cn("block w-[3px] rounded-full", active ? "bg-primary" : "bg-line")} style={{ height: `${h}%`, animationDelay: `${(i % 8) * 0.08}s` }} />
      ))}
    </div>
  );
}

export function VoiceStudio({
  agentId, agentName, settings, current, voiceReady, platform = false, vapiVoices, azureVoices, elevenModels, cartesiaModels,
  sarvamSpeakers = [], sarvamModels = [], sarvamReady = false,
}: {
  agentId: number; agentName: string; settings: AgentSettings; current: Current;
  /** The platform's voice service is set up (samples can play). */
  voiceReady: boolean;
  /** The platform owner sees every voice engine; customers only the curated voices. */
  platform?: boolean;
  vapiVoices: VoiceCard[]; azureVoices: VoiceCard[]; elevenModels: Model[]; cartesiaModels: Model[];
  sarvamSpeakers?: Model[]; sarvamModels?: Model[]; sarvamReady?: boolean;
}) {
  const vapi = useRef<Vapi | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [sarvamModel, setSarvamModel] = useState(current.provider === "sarvam" && current.voiceModel && sarvamModels.some((m) => m.id === current.voiceModel) ? current.voiceModel : sarvamModels[0]?.id ?? "");
  const timer = useRef<number | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [state, save, saving] = useActionState(saveVoice, undefined);
  const [eleven, setEleven] = useState({ voiceId: current.provider === "11labs" ? current.voiceId : "", model: current.provider === "11labs" && current.voiceModel ? current.voiceModel : elevenModels[0].id });
  const [cartesia, setCartesia] = useState({ voiceId: current.provider === "cartesia" ? current.voiceId : "", model: current.provider === "cartesia" && current.voiceModel ? current.voiceModel : cartesiaModels[0].id });

  const stopAll = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    const v = vapi.current;
    vapi.current = null;
    void v?.stop();
    const a = audio.current;
    audio.current = null;
    if (a) { a.pause(); a.src = ""; }
    setPlaying(null);
    setProgress(0);
  };
  useEffect(() => () => stopAll(), []);

  /** A real sample: a short call the server creates (an assistant that only says its first line); we only listen. */
  async function play(key: string, voice: { provider: string; voiceId: string; voiceModel?: string | null }) {
    if (playing === key) return stopAll();
    stopAll();
    setError("");
    if (!voiceReady) return setError(platform ? "Save the Vapi private key on the Connections page to play samples." : "Voice samples will be available once your calling line is set up.");
    if (!voice.voiceId) return setError("Enter the voice id first.");
    setPlaying(key);
    try {
      const made = await startVoiceSample({ agentId, provider: voice.provider, voiceId: voice.voiceId, voiceModel: voice.voiceModel ?? null });
      if (made.error || !made.webCallUrl) {
        setError(made.error ?? "The sample could not be played.");
        return stopAll();
      }
      const { default: VapiClient } = await import("@vapi-ai/web");
      // Listen-only: the call was created on the server; the browser joins with the microphone off.
      const v = new VapiClient("server-created-call", undefined, { avoidEval: true }, { startAudioOff: true });
      vapi.current = v;
      let spoke = false;
      v.on("call-start", () => {
        v.setMuted(true);
        const started = Date.now();
        timer.current = window.setInterval(() => setProgress(Math.min(100, ((Date.now() - started) / (SAMPLE_SECONDS * 1000)) * 100)), 120);
      });
      v.on("speech-start", () => { spoke = true; });
      v.on("speech-end", () => { if (spoke && vapi.current === v) stopAll(); });
      v.on("call-end", () => { if (vapi.current === v) stopAll(); });
      v.on("error", (e: unknown) => {
        const msg = (e as { error?: { message?: string }; message?: string })?.error?.message ?? (e as { message?: string })?.message;
        setError(platform && typeof msg === "string" ? `Could not play the sample: ${msg}` : "The sample could not be played right now. Please try again.");
        if (vapi.current === v) stopAll();
      });
      await v.reconnect({ webCallUrl: made.webCallUrl, id: made.id });
      // Safety stop if the provider never reports the end of speech.
      window.setTimeout(() => { if (vapi.current === v) stopAll(); }, 20_000);
    } catch (e) {
      setError(platform && e instanceof Error ? `Could not play the sample: ${e.message}` : "The sample could not be played right now. Please try again.");
      stopAll();
    }
  }

  /** Sarvam samples: spoken on the server with the workspace's Sarvam key, played here as a WAV. */
  async function playSarvam(key: string, speaker: string) {
    if (playing === key) return stopAll();
    stopAll();
    setError("");
    if (!sarvamReady) return setError("Save your Sarvam key on the Connections page to play Sarvam voices.");
    setPlaying(key);
    const r = await sarvamSample({ agentId, speaker, model: sarvamModel });
    if (!r.wav) {
      setError(r.error ?? "Could not play the sample.");
      return stopAll();
    }
    const bytes = Uint8Array.from(atob(r.wav), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
    const a = new Audio(url);
    a.addEventListener("emptied", () => URL.revokeObjectURL(url), { once: true });
    audio.current = a;
    const started = Date.now();
    timer.current = window.setInterval(() => {
      const total = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : SAMPLE_SECONDS;
      setProgress(Math.min(100, ((Date.now() - started) / (total * 1000)) * 100));
    }, 120);
    a.onended = () => { if (audio.current === a) stopAll(); };
    a.onerror = () => { if (audio.current === a) { setError("The browser could not play the sample."); stopAll(); } };
    a.play().catch(() => { if (audio.current === a) { setError("The browser blocked audio playback. Click play again."); stopAll(); } });
  }

  const isCurrent = (provider: string, voiceId: string) => current.provider === provider && current.voiceId === voiceId;

  const voiceButton = ({ provider, voiceId, voiceModel, disabled }: { provider: string; voiceId: string; voiceModel?: string; disabled?: boolean }) =>
    isCurrent(provider, voiceId) && (voiceModel === undefined || voiceModel === current.voiceModel) ? (
      <span className="inline-flex h-9 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-primary"><Check size={16} /> In use</span>
    ) : (
      <form action={save}>
        <input type="hidden" name="agentId" value={agentId} />
        <input type="hidden" name="voiceProvider" value={provider} />
        <input type="hidden" name="voiceId" value={voiceId} />
        <input type="hidden" name="voiceModel" value={voiceModel ?? ""} />
        <button className="btn btn-ghost btn-sm" disabled={saving || disabled}>Use this voice</button>
      </form>
    );

  const playButton = ({ k, voice, label }: { k: string; voice: { provider: string; voiceId: string; voiceModel?: string | null }; label: string }) => (
    <button
      type="button"
      onClick={() => void play(k, voice)}
      disabled={!voiceReady}
      aria-label={playing === k ? `Stop ${label}` : `Play a sample of ${label}`}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-on-primary transition-colors hover:bg-primary-strong disabled:opacity-40"
    >
      {playing === k ? <Pause size={18} /> : <Play size={18} className="translate-x-px" />}
    </button>
  );

  const progressBar = (k: string) => (
    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-subtle">
      <div className="h-full rounded-full bg-primary transition-[width] duration-100" style={{ width: `${playing === k ? progress : 0}%` }} />
    </div>
  );

  const card = (c: VoiceCard) => {
    const k = `${c.provider}:${c.voiceId}`;
    const selected = isCurrent(c.provider, c.voiceId);
    return (
      <li key={k} className={cn("rounded-xl border bg-card p-4 text-ink transition-colors", selected ? "border-primary bg-active ring-1 ring-primary" : "border-line hover:border-ink/20")}>
        <div className="flex items-start gap-3">
          {playButton({ k, voice: c, label: c.name })}
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              {c.name}
              {c.recommended && <span className="rounded-md bg-mint-50 px-1.5 py-0.5 text-[0.68rem] font-semibold text-primary-strong">Recommended</span>}
            </p>
            <p className="mt-0.5 text-xs text-muted">{[c.accent, c.gender].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="mt-3"><Wave active={playing === k} /></div>
        {progressBar(k)}
        <div className="mt-3 flex justify-end">{voiceButton({ provider: c.provider, voiceId: c.voiceId })}</div>
      </li>
    );
  };

  return (
    <div className="space-y-8 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3">
        <p className="text-sm text-ink-2">
          Choosing a voice for <b className="text-ink">{agentName}</b>. Sample line: <span className="text-muted">“{sampleLine(settings)}”</span>
        </p>
        {!voiceReady && <p className="text-xs font-semibold text-warning">{platform ? "Save the Vapi private key on the Connections page to play samples." : "Voice samples will be available once your calling line is set up."}</p>}
      </div>
      {(error || state?.error || state?.ok) && (
        <p role={state?.ok && !error && !state?.error ? "status" : "alert"} className={cn("flex items-start gap-2 rounded-xl px-4 py-3 text-sm", error || state?.error ? "bg-failed/12 text-failed" : "bg-mint-50 text-primary-strong")}>
          {!error && !state?.error && <CircleCheck size={17} className="mt-0.5 shrink-0" />}
          {error || state?.error || state?.ok}
        </p>
      )}

      <section>
        <h2 className="text-xl font-semibold text-ink">Natural voices <span className="text-sm font-normal text-muted">· most human, recommended</span></h2>
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{vapiVoices.map(card)}</ul>
      </section>

      {platform && <section>
        <h2 className="text-xl font-semibold text-ink">Premium voice libraries</h2>
        <p className="mt-1 text-sm text-muted">Pick an Indian / Hindi voice in the provider&apos;s library, copy its id and paste it here.</p>
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {([
            { provider: "11labs", title: "ElevenLabs", hint: "elevenlabs.io → Voice Library", models: elevenModels, val: eleven, set: setEleven },
            { provider: "cartesia", title: "Cartesia Sonic", hint: "play.cartesia.ai → Voices", models: cartesiaModels, val: cartesia, set: setCartesia },
          ] as const).map((p) => {
            const k = `${p.provider}:custom`;
            const selected = current.provider === p.provider;
            return (
              <div key={p.provider} className={cn("rounded-xl border bg-card p-4 text-ink", selected ? "border-primary bg-active ring-1 ring-primary" : "border-line")}>
                <div className="flex items-start gap-3">
                  {playButton({ k, voice: { provider: p.provider, voiceId: p.val.voiceId.trim(), voiceModel: p.val.model }, label: p.title })}
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 font-semibold"><Sparkles size={15} className="text-primary" /> {p.title}</p>
                    <p className="mt-0.5 text-xs text-muted">{p.hint}</p>
                  </div>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <input value={p.val.voiceId} onChange={(e) => p.set({ ...p.val, voiceId: e.target.value })} placeholder="Voice id" aria-label={`${p.title} voice id`} className="input font-mono text-[0.8rem]" />
                  <select value={p.val.model} onChange={(e) => p.set({ ...p.val, model: e.target.value })} aria-label={`${p.title} model`} className="input">
                    {p.models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                </div>
                <div className="mt-3"><Wave active={playing === k} /></div>
                {progressBar(k)}
                <div className="mt-3 flex justify-end">
                  {voiceButton({ provider: p.provider, voiceId: p.val.voiceId.trim(), voiceModel: p.val.model, disabled: p.val.voiceId.trim().length < 2 })}
                </div>
              </div>
            );
          })}
        </div>
      </section>}

      {platform && sarvamSpeakers.length > 0 && (
        <section>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-ink">Sarvam Indian voices <span className="text-sm font-normal text-muted">· Hindi, Hinglish and 10 Indian languages</span></h2>
              <p className="mt-1 text-sm text-muted">
                {sarvamReady ? "Spoken with your own Sarvam key." : <>Save your Sarvam key on the <Link href="/app/connections" className="font-semibold text-primary">Connections</Link> page to use these voices.</>}
              </p>
            </div>
            <label className="block w-full sm:w-64">
              <span className="sr-only">Sarvam model</span>
              <select value={sarvamModel} onChange={(e) => setSarvamModel(e.target.value)} className="input" aria-label="Sarvam model">
                {sarvamModels.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
          </div>
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {sarvamSpeakers.map((v) => {
              const k = `sarvam:${v.id}`;
              const [name, gender = ""] = v.label.split(" · ");
              const selected = isCurrent("sarvam", v.id);
              return (
                <li key={k} className={cn("rounded-xl border bg-card p-4 text-ink transition-colors", selected ? "border-primary bg-active ring-1 ring-primary" : "border-line hover:border-ink/20")}>
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => void playSarvam(k, v.id)}
                      disabled={!sarvamReady}
                      aria-label={playing === k ? `Stop ${name}` : `Play a sample of ${name}`}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-on-primary transition-colors hover:bg-primary-strong disabled:opacity-40"
                    >
                      {playing === k ? <Pause size={18} /> : <Play size={18} className="translate-x-px" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{name}</p>
                      <p className="mt-0.5 text-xs text-muted">Sarvam Bulbul · {gender.replace(/\s*\(.*\)$/, "")}</p>
                    </div>
                  </div>
                  <div className="mt-3"><Wave active={playing === k} /></div>
                  {progressBar(k)}
                  <div className="mt-3 flex justify-end">{voiceButton({ provider: "sarvam", voiceId: v.id, voiceModel: sarvamModel, disabled: !sarvamReady })}</div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h2 className="text-xl font-semibold text-ink">Studio voices <span className="text-sm font-normal text-muted">· very clear, speed adjustable</span></h2>
        {!platform && <p className="mt-1 text-sm text-muted">Need a special voice, accent or language? Our team can add a custom voice for your workspace.</p>}
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{azureVoices.map(card)}</ul>
      </section>
    </div>
  );
}
