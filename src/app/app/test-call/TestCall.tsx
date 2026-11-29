"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneCall, PhoneOff } from "lucide-react";
import type Vapi from "@vapi-ai/web";
import { cn } from "@/lib/util";
import type { BuildResult } from "./actions";

type Line = { role: "assistant" | "user"; text: string; final: boolean };

/**
 * Talk to an assistant from the browser (a Vapi web call, no phone number used).
 * - `assistantId`: a connected agent — the call is saved as a browser test (Calls → Browser tests).
 * - `prepare`: builds an inline, unsaved test assistant on the server right before the call starts
 *   (an agent that is not connected yet, or the quick test without an agent).
 */
export function TestCall({
  publicKey, assistantId, prepare, variables, title, badge,
}: {
  publicKey: string;
  assistantId?: string;
  prepare?: () => Promise<BuildResult>;
  variables: Record<string, string>;
  title: string;
  badge: string;
}) {
  const vapi = useRef<Vapi | null>(null);
  const [state, setState] = useState<"idle" | "preparing" | "connecting" | "live" | "ended">("idle");
  const [lines, setLines] = useState<Line[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const box = useRef<HTMLOListElement>(null);

  useEffect(() => () => void vapi.current?.stop(), []);
  useEffect(() => {
    if (state !== "live") return;
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [state]);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" });
  }, [lines]);

  async function start() {
    setError("");
    setLines([]);
    setSeconds(0);
    setMuted(false);
    try {
      let target: string | Record<string, unknown> | undefined = assistantId;
      let values = variables;
      if (!target && prepare) {
        setState("preparing");
        const built = await prepare();
        if (built.error || !built.assistant) {
          setError(built.error ?? "Could not prepare the test assistant.");
          setState("idle");
          return;
        }
        target = built.assistant;
        values = { ...variables, ...(built.variables ?? {}) };
      }
      if (!target) {
        setError("Nothing to call yet.");
        setState("idle");
        return;
      }
      setState("connecting");
      if (!vapi.current) {
        // Loaded only when needed, so the rest of the portal stays light.
        const { default: VapiClient } = await import("@vapi-ai/web");
        const v = new VapiClient(publicKey, undefined, { avoidEval: true });
        v.on("call-start", () => setState("live"));
        v.on("call-end", () => { setState("ended"); setSpeaking(false); setLevel(0); });
        v.on("speech-start", () => setSpeaking(true));
        v.on("speech-end", () => setSpeaking(false));
        v.on("volume-level", (l: number) => setLevel(l));
        v.on("error", (e: unknown) => {
          console.error("[vapi test-call error]", e);
          const err = e as { errorMsg?: string; error?: { message?: string; msg?: string }; message?: string };
          const msg = err?.error?.message ?? err?.error?.msg ?? err?.errorMsg ?? err?.message;
          setError(typeof msg === "string" && msg ? msg : "The call failed. Check the Vapi public key, the assistant and microphone permission.");
          setState("ended");
        });
        v.on("message", (m: { type?: string; role?: string; transcript?: string; transcriptType?: string }) => {
          if (m.type !== "transcript" || !m.transcript || (m.role !== "assistant" && m.role !== "user")) return;
          const line: Line = { role: m.role, text: m.transcript, final: m.transcriptType === "final" };
          setLines((prev) => {
            const last = prev[prev.length - 1];
            // Partial transcripts replace the line being spoken; a final one closes it.
            if (last && !last.final && last.role === line.role) return [...prev.slice(0, -1), line];
            return [...prev, line];
          });
        });
        vapi.current = v;
      }
      // The SDK accepts an assistant id or a full (inline) assistant object.
      await vapi.current.start(target as Parameters<Vapi["start"]>[0], { variableValues: values });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the call.");
      setState("idle");
    }
  }

  const live = state === "live";
  const busy = state === "preparing" || state === "connecting";
  const mm = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const label = state === "idle" ? "Ready" : state === "preparing" ? "Preparing the agent…" : state === "connecting" ? "Connecting…" : live ? (speaking ? "Agent speaking" : "Listening…") : "Call ended";

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
      <div className="panel-brand relative overflow-hidden rounded-xl p-6 text-center">
        <div className="flex items-center justify-between gap-2 text-left">
          <p className="min-w-0 truncate text-xs font-semibold uppercase tracking-[0.12em] text-muted">{title}</p>
          <span className="shrink-0 rounded-md border border-line bg-card px-2 py-0.5 text-[0.68rem] font-semibold text-ink-2">{badge}</span>
        </div>
        <div className="relative mx-auto mt-6 grid h-36 w-36 place-items-center">
          <span className="absolute inset-0 rounded-full bg-primary/10 transition-transform duration-150" style={{ transform: `scale(${1 + (live ? Math.min(level, 1) * 0.35 : 0)})` }} />
          <span className={cn("absolute inset-3 rounded-full bg-primary/10", speaking && "animate-ping")} />
          <span className={cn("relative grid h-20 w-20 place-items-center rounded-full", live ? "bg-primary text-on-primary" : "bg-card text-primary ring-1 ring-line")}><PhoneCall size={30} /></span>
        </div>
        <p className="mt-5 text-base font-semibold text-ink" role="status">{label}</p>
        <p className="digits mt-1 text-sm text-muted">{live || state === "ended" ? mm : "—"}</p>
        <div className="mt-5 flex justify-center gap-2">
          {live || busy ? (
            <>
              <button type="button" onClick={() => { const m = !muted; vapi.current?.setMuted(m); setMuted(m); }} className="btn btn-ghost w-11 p-0" aria-label={muted ? "Unmute" : "Mute"} disabled={!live}>
                {muted ? <MicOff size={18} /> : <Mic size={18} />}
              </button>
              <button type="button" onClick={() => void vapi.current?.stop()} className="btn btn-danger" disabled={state === "preparing"}><PhoneOff size={16} /> End</button>
            </>
          ) : (
            <button type="button" onClick={start} className="btn"><Mic size={16} /> {state === "ended" ? "Call again" : "Start live test"}</button>
          )}
        </div>
        {error && <p role="alert" className="mt-4 rounded-lg border border-failed/30 bg-failed/10 px-3 py-2 text-left text-sm text-failed">{error}</p>}
      </div>
      <div className="glass flex min-h-[420px] flex-col rounded-xl">
        <p className="border-b border-line px-4 py-3 text-sm font-semibold">Live transcript</p>
        <ol ref={box} className="scroll-thin flex-1 space-y-2.5 overflow-y-auto p-4" aria-live="polite">
          {lines.map((l, i) => (
            <li key={i} className={cn("flex", l.role === "user" ? "justify-end" : "justify-start")}>
              <span className={cn("max-w-[85%] rounded-xl px-3.5 py-2 text-sm", l.role === "user" ? "rounded-br-sm bg-primary text-on-primary" : "rounded-bl-sm bg-card-2 text-ink ring-1 ring-line", !l.final && "opacity-70")}>{l.text}</span>
            </li>
          ))}
          {!lines.length && <li className="grid h-full place-items-center text-center text-sm text-muted">Press “Start live test”, allow the microphone, and speak as a customer would.</li>}
        </ol>
      </div>
    </div>
  );
}
