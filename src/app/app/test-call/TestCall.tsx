"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/PortalLink";
import { ArrowRight, Loader2, Mic, MicOff, PhoneCall, PhoneOff } from "lucide-react";
import type Vapi from "@vapi-ai/web";
import { cn } from "@/lib/util";
import { checkMicrophone } from "../_components/voice-page";
import { saveBrowserTest, type StartResult } from "./actions";

type Line = { role: "assistant" | "user"; text: string; final: boolean };
type Saving = { state: "none" | "saving" | "saved" | "failed"; callId?: number; recording?: boolean };

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/**
 * Talk to an agent from the browser (no phone number used). `start` asks the server to create the call
 * (with the platform's keys, capped by the wallet); the browser only joins the call room it gets back.
 * When the call ends, the page asks the server to save it (transcript + recording) as a browser test and
 * to charge the wallet, so nothing depends on the provider's webhook reaching this app.
 */
export function TestCall({
  agentId, start: startCall, title, badge,
}: {
  agentId?: number;
  start: () => Promise<StartResult>;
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
  const callId = useRef<string | null>(null);
  const saved = useRef(new Set<string>());
  const [saving, setSaving] = useState<Saving>({ state: "none" });
  // The caller's own microphone, as it reaches the call (after the browser's noise filter).
  const [micLevel, setMicLevel] = useState(0);
  const [micHint, setMicHint] = useState("");
  const micPeak = useRef(0);
  const mutedRef = useRef(false);
  const micTimers = useRef<number[]>([]);
  const clearMicTimers = () => { micTimers.current.forEach((t) => window.clearTimeout(t)); micTimers.current = []; };

  /**
   * Shows a live "your microphone" meter and repairs the usual cause of "the agent does not hear me": the
   * browser noise filter (Krisp) that the Vapi SDK switches on can fail on some machines and send silence.
   * If nothing at all reaches the call in the first 10 seconds, the filter is switched off (Vapi still
   * removes background noise on its side) and, if it is still silent, the page says what to check.
   */
  function watchMic() {
    const call = vapi.current?.getDailyCallObject();
    if (!call) return;
    micPeak.current = 0;
    call.on("local-audio-level", (e) => {
      const l = Number(e?.audioLevel) || 0;
      if (l > micPeak.current) micPeak.current = l;
      if (l > 0.01) setMicHint("");
      setMicLevel(l);
    });
    call.startLocalAudioLevelObserver(150).catch(() => undefined);
    micTimers.current.push(window.setTimeout(async () => {
      if (micPeak.current > 0.01 || mutedRef.current) return;
      try {
        await call.updateInputSettings({ audio: { processor: { type: "none" } } });
        call.setLocalAudio(true);
      } catch {
        /* the call may already have ended */
      }
      micTimers.current.push(window.setTimeout(() => {
        if (micPeak.current <= 0.01 && !mutedRef.current) {
          setMicHint("We can't hear your microphone. Check that the right microphone is selected (lock icon in the address bar → Microphone, or your system sound settings), that it is not muted, then end and start the call again.");
        }
      }, 6000));
    }, 10000));
  }

  /** Read the finished call back from Vapi until the transcript and recording are stored (about 30 s at most). */
  async function persist() {
    const id = callId.current;
    if (!id || saved.current.has(id)) return;
    saved.current.add(id);
    setSaving({ state: "saving" });
    let last: Saving = { state: "failed" };
    for (let i = 0; i < 10; i++) {
      await wait(i === 0 ? 2500 : 3500);
      const r = await saveBrowserTest(id, agentId ?? null).catch(() => null);
      if (r?.status === "saved") {
        last = { state: "saved", callId: r.callId, recording: Boolean(r.hasRecording) };
        // The recording link can arrive a few seconds after the transcript.
        if (r.hasRecording || i >= 6) break;
        setSaving(last);
      }
    }
    setSaving(last);
  }

  useEffect(() => () => { clearMicTimers(); void vapi.current?.stop(); }, []);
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
    mutedRef.current = false;
    setMicHint("");
    setMicLevel(0);
    clearMicTimers();
    setSaving({ state: "none" });
    callId.current = null;
    try {
      // Ask for the microphone first: a blocked microphone otherwise gives a call where the agent never hears you.
      const micError = await checkMicrophone();
      if (micError) {
        setError(micError);
        setState("idle");
        return;
      }
      setState("preparing");
      const made = await startCall();
      if (made.error || !made.webCallUrl) {
        setError(made.error ?? "The test call could not be started.");
        setState("idle");
        return;
      }
      setState("connecting");
      if (!vapi.current) {
        // Loaded only when needed, so the rest of the portal stays light.
        const { default: VapiClient } = await import("@vapi-ai/web");
        // The call is created on the server: the browser holds no key, it only joins the room.
        const v = new VapiClient("server-created-call", undefined, { avoidEval: true });
        v.on("call-start", () => setState("live"));
        v.on("call-end", () => { clearMicTimers(); setState("ended"); setSpeaking(false); setLevel(0); setMicLevel(0); void persist(); });
        v.on("speech-start", () => setSpeaking(true));
        v.on("speech-end", () => setSpeaking(false));
        v.on("volume-level", (l: number) => setLevel(l));
        v.on("error", (e: unknown) => {
          const msg = (e as { error?: { message?: string }; message?: string })?.error?.message ?? (e as { message?: string })?.message;
          setError(typeof msg === "string" && !/vapi|daily|key|token/i.test(msg) ? msg : "The call was interrupted. Check your microphone and internet connection, then try again.");
          setState("ended");
          void persist();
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
      callId.current = made.id ?? null;
      await vapi.current.reconnect({ webCallUrl: made.webCallUrl, id: made.id });
      watchMic();
      setState((st) => (st === "connecting" ? "live" : st));
    } catch (e) {
      console.warn("[test call]", e);
      setError("Could not join the call. Check your internet connection and try again.");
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
        {live && (
          <div className="mx-auto mt-3 flex max-w-[220px] items-center gap-2 text-left" aria-label="Your microphone level">
            {muted ? <MicOff size={14} className="shrink-0 text-muted" /> : <Mic size={14} className="shrink-0 text-muted" />}
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
              <span className="block h-full rounded-full bg-primary transition-[width] duration-150" style={{ width: `${muted ? 0 : Math.min(100, Math.round(Math.sqrt(micLevel) * 160))}%` }} />
            </span>
            <span className="shrink-0 text-[0.68rem] text-muted">{muted ? "Muted" : "Your mic"}</span>
          </div>
        )}
        <div className="mt-5 flex justify-center gap-2">
          {live || busy ? (
            <>
              <button type="button" onClick={() => { const m = !muted; vapi.current?.setMuted(m); setMuted(m); mutedRef.current = m; }} className="btn btn-ghost w-11 p-0" aria-label={muted ? "Unmute" : "Mute"} disabled={!live}>
                {muted ? <MicOff size={18} /> : <Mic size={18} />}
              </button>
              <button type="button" onClick={() => void vapi.current?.stop()} className="btn btn-danger" disabled={state === "preparing"}><PhoneOff size={16} /> End</button>
            </>
          ) : (
            <button type="button" onClick={start} className="btn"><Mic size={16} /> {state === "ended" ? "Call again" : "Start live test"}</button>
          )}
        </div>
        {micHint && live && <p role="alert" className="mt-4 rounded-lg border border-failed/30 bg-failed/10 px-3 py-2 text-left text-sm text-failed">{micHint}</p>}
        {error && <p role="alert" className="mt-4 rounded-lg border border-failed/30 bg-failed/10 px-3 py-2 text-left text-sm text-failed">{error}</p>}
        {saving.state !== "none" && (
          <p role="status" className="mt-4 rounded-lg border border-line bg-card px-3 py-2 text-left text-sm text-ink-2">
            {saving.state === "saving" && <span className="inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Saving the call and recording…</span>}
            {saving.state === "saved" && (
              <>
                {saving.recording ? "Saved with the recording." : "Saved. The recording is still being prepared by the voice service: open the call in a minute and it will appear."}{" "}
                {saving.callId && <Link href={`/app/calls/${saving.callId}`} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">Open the call <ArrowRight size={13} /></Link>}
              </>
            )}
            {saving.state === "failed" && "The call could not be saved. Check the Vapi private key on the Connections page."}
          </p>
        )}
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
