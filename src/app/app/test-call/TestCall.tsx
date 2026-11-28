"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneCall, PhoneOff } from "lucide-react";
import type Vapi from "@vapi-ai/web";
import { cn } from "@/lib/util";

type Line = { role: "assistant" | "user"; text: string; final: boolean };
type MicDevice = { deviceId: string; label: string };

const NON_FATAL_VAPI_ERRORS = new Set(["audio-processing-setup-error", "audio-observer-setup-error"]);

/**
 * Talk to the assistant from the browser (a Vapi web call, no phone number used). Saved as a test call:
 * transcript, tools and summary appear under Calls → Browser tests.
 */
export function TestCall({ publicKey, assistantId, variables }: { publicKey: string; assistantId: string; variables: Record<string, string> }) {
  const vapi = useRef<Vapi | null>(null);
  const [state, setState] = useState<"idle" | "connecting" | "live" | "ended">("idle");
  const [lines, setLines] = useState<Line[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [level, setLevel] = useState(0);
  const [mics, setMics] = useState<MicDevice[]>([]);
  const [selectedMic, setSelectedMic] = useState("");
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const box = useRef<HTMLOListElement>(null);

  useEffect(() => {
    return () => {
      void vapi.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (state !== "live") return;
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [state]);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" });
  }, [lines]);

  async function onMicChange(nextId: string) {
    setSelectedMic(nextId);
    if (state === "live" || state === "connecting") {
      try {
        await vapi.current?.setInputDevicesAsync({ audioDeviceId: nextId });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not switch microphone.");
      }
    }
  }

  async function start() {
    setError("");
    setLines([]);
    setSeconds(0);
    setMuted(false);
    setState("connecting");
    try {
      // Check mic permission cleanly and release the probe stream immediately so Daily/Vapi owns the mic exclusively.
      const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices
        .filter((d) => d.kind === "audioinput")
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
      setMics(inputs);
      if (!selectedMic && inputs.length > 0) {
        const activeId = probe.getAudioTracks()[0]?.getSettings().deviceId;
        setSelectedMic(activeId || inputs[0].deviceId);
      }
      probe.getTracks().forEach((t) => t.stop());

      if (!vapi.current) {
        // Loaded only when needed, so the rest of the portal stays light.
        const { default: VapiClient } = await import("@vapi-ai/web");
        const v = new VapiClient(publicKey, undefined, { avoidEval: true });
        v.on("call-start", () => setState("live"));
        v.on("call-start-success", () => setState("live"));
        v.on("call-end", () => {
          setState("ended");
          setSpeaking(false);
          setLevel(0);
        });
        v.on("speech-start", () => {
          setState("live");
          setSpeaking(true);
        });
        v.on("speech-end", () => setSpeaking(false));
        v.on("volume-level", (l: number) => setLevel(l));
        v.on("error", (e: unknown) => {
          console.error("Vapi client error:", e);
          const errObj = e as {
            error?: { message?: string; errorMsg?: string; msg?: string } | string;
            message?: string;
            errorMsg?: string;
            type?: string;
          };
          if (errObj?.type && NON_FATAL_VAPI_ERRORS.has(errObj.type)) return;
          const nested = typeof errObj?.error === "object" && errObj.error ? errObj.error.message ?? errObj.error.errorMsg ?? errObj.error.msg : errObj?.error;
          const rawMsg = nested ?? errObj?.message ?? errObj?.errorMsg ?? (errObj?.type ? `Call ended (${errObj.type})` : null);
          if (rawMsg === "Meeting has ended") {
            setError("Call ended due to silence or connection close. Make sure your Windows microphone is not muted.");
          } else {
            setError(typeof rawMsg === "string" && rawMsg.length > 0 ? rawMsg : "The call ended unexpectedly.");
          }
          setState("ended");
        });
        v.on("message", (m: { type?: string; role?: string; transcript?: string; transcriptType?: string }) => {
          if (m.type !== "transcript" || !m.transcript || (m.role !== "assistant" && m.role !== "user")) return;
          setState((s) => (s === "connecting" ? "live" : s));
          const line: Line = { role: m.role, text: m.transcript, final: m.transcriptType === "final" };
          setLines((prev) => {
            const last = prev[prev.length - 1];
            if (last && !last.final && last.role === line.role) return [...prev.slice(0, -1), line];
            return [...prev, line];
          });
        });
        vapi.current = v;
      }

      const call = await vapi.current.start(assistantId, { variableValues: variables });
      if (call) setState((s) => (s === "connecting" ? "live" : s));
    } catch (e) {
      setError(
        e instanceof Error && e.name === "NotAllowedError"
          ? "Microphone permission denied. Click the icon on the left of the address bar and allow Microphone."
          : e instanceof Error
            ? e.message
            : "Could not start the call.",
      );
      setState("idle");
    }
  }

  const live = state === "live";
  const mm = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
      <div className="glass-blue relative overflow-hidden rounded-3xl p-6 text-center">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-white/15 blur-2xl" />
        <p className="eyebrow text-white/75">{variables.agentName} · {variables.businessName}</p>
        <div className="relative mx-auto mt-6 grid h-40 w-40 place-items-center">
          <span className="absolute inset-0 rounded-full bg-white/15 transition-transform duration-150" style={{ transform: `scale(${1 + (live ? Math.min(level, 1) * 0.35 : 0)})` }} />
          <span className={cn("absolute inset-3 rounded-full bg-white/20", speaking && "animate-ping")} />
          <span className="relative grid h-24 w-24 place-items-center rounded-full bg-white text-primary shadow-xl"><PhoneCall size={34} /></span>
        </div>
        <p className="mt-5 text-lg font-extrabold">{state === "idle" ? "Ready" : state === "connecting" ? "Connecting…" : live ? (speaking ? "Agent speaking" : "Listening…") : "Call ended"}</p>
        <p className="digits mt-1 text-white/85">{live || state === "ended" ? mm : "—"}</p>

        {(live || state === "connecting") && mics.length > 1 && (
          <div className="mx-auto mt-4 max-w-[240px] text-left">
            <select
              aria-label="Select microphone"
              value={selectedMic}
              onChange={(e) => void onMicChange(e.target.value)}
              className="w-full rounded-xl bg-white/15 px-2.5 py-1.5 text-xs font-medium text-white outline-none ring-1 ring-white/25"
            >
              {mics.map((m) => (
                <option key={m.deviceId} value={m.deviceId} className="text-slate-900">
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="mt-6 flex justify-center gap-3">
          {live || state === "connecting" ? (
            <>
              <button type="button" onClick={() => { const m = !muted; vapi.current?.setMuted(m); setMuted(m); }} className="btn btn-white h-12 w-12 rounded-full p-0" aria-label={muted ? "Unmute" : "Mute"} disabled={!live}>
                {muted ? <MicOff size={20} /> : <Mic size={20} />}
              </button>
              <button type="button" onClick={() => void vapi.current?.stop()} className="btn btn-danger h-12 rounded-full px-6"><PhoneOff size={18} /> End</button>
            </>
          ) : (
            <button type="button" onClick={start} className="btn btn-white h-12 rounded-full px-7"><Mic size={18} /> {state === "ended" ? "Call again" : "Start talking"}</button>
          )}
        </div>
        {error && <p role="alert" className="mt-4 rounded-xl bg-white/95 px-3 py-2 text-sm font-semibold text-rose-700">{error}</p>}
      </div>
      <div className="glass flex min-h-[420px] flex-col rounded-3xl">
        <p className="border-b border-blue-100/70 px-5 py-3.5 text-sm font-bold">Live transcript</p>
        <ol ref={box} className="scroll-thin flex-1 space-y-3 overflow-y-auto p-5" aria-live="polite">
          {lines.map((l, i) => (
            <li key={i} className={cn("flex", l.role === "user" ? "justify-end" : "justify-start")}>
              <span className={cn("max-w-[85%] rounded-2xl px-4 py-2.5 text-sm", l.role === "user" ? "rounded-br-md bg-gradient-to-br from-blue-600 to-sky-500 text-white" : "rounded-bl-md bg-white/90 ring-1 ring-blue-100", !l.final && "opacity-70")}>{l.text}</span>
            </li>
          ))}
          {!lines.length && <li className="grid h-full place-items-center text-center text-sm text-muted">Press “Start talking”, allow the microphone, and speak as a customer would.</li>}
        </ol>
      </div>
    </div>
  );
}
