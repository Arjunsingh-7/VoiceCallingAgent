"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquare, Mic, PhoneIncoming, PhoneOff, PhoneOutgoing, Send } from "lucide-react";
import type Vapi from "@vapi-ai/web";
import { cn } from "@/lib/util";

type ChatMsg = { role: "user" | "assistant"; text: string };

/**
 * ElevenLabs-inspired interactive demo widget for the public homepage:
 * - Voice | Chat tab switcher
 * - Audio-reactive glowing Orb with "Call Agent" (live browser voice) & "Get a call" (CRM callback)
 * - Live Knowledge Base + AI Chat
 */
export function VoiceOrbDemo({ publicKey }: { publicKey: string }) {
  const [tab, setTab] = useState<"voice" | "chat">("voice");
  const [agentInfo, setAgentInfo] = useState<{ assistantId: string | null; agentName: string; businessName: string; industry: string }>({
    assistantId: null,
    agentName: "Ava",
    businessName: "MultiVoice",
    industry: "AI Voice Agent",
  });

  // Voice state
  const vapi = useRef<Vapi | null>(null);
  const [callState, setCallState] = useState<"idle" | "connecting" | "live">("idle");
  const [speaking, setSpeaking] = useState(false);
  const [level, setLevel] = useState(0);
  const [voiceCaption, setVoiceCaption] = useState("");
  const [voiceError, setVoiceError] = useState("");

  // "Get a call" callback form state
  const [showCallback, setShowCallback] = useState(false);
  const [cbName, setCbName] = useState("");
  const [cbPhone, setCbPhone] = useState("");
  const [cbBusy, setCbBusy] = useState(false);
  const [cbMsg, setCbMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Chat state
  const [messages, setMessages] = useState<ChatMsg[]>([
    { role: "assistant", text: "Hi! Ask me anything about our services, pricing, or switch to Voice to talk live." },
  ]);
  const [input, setInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const chatBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void fetch("/api/demo/chat")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setAgentInfo(d);
      })
      .catch(() => undefined);

    return () => {
      void vapi.current?.stop();
    };
  }, []);

  useEffect(() => {
    chatBox.current?.scrollTo({ top: chatBox.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function toggleCall() {
    setVoiceError("");
    setShowCallback(false);

    if (callState !== "idle") {
      await vapi.current?.stop();
      setCallState("idle");
      setSpeaking(false);
      setLevel(0);
      return;
    }

    if (!publicKey || !agentInfo.assistantId) {
      setVoiceError("Voice demo is not configured yet. Try Chat or Get a call.");
      return;
    }

    setCallState("connecting");
    setVoiceCaption("");
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
      probe.getTracks().forEach((t) => t.stop());
      if (!vapi.current) {
        const { default: VapiClient } = await import("@vapi-ai/web");
        const v = new VapiClient(publicKey, undefined, { avoidEval: true });
        v.on("call-start", () => setCallState("live"));
        v.on("call-start-success", () => setCallState("live"));
        v.on("call-end", () => {
          setCallState("idle");
          setSpeaking(false);
          setLevel(0);
        });
        v.on("speech-start", () => {
          setCallState("live");
          setSpeaking(true);
        });
        v.on("speech-end", () => setSpeaking(false));
        v.on("volume-level", (l: number) => setLevel(l));
        v.on("message", (m: { type?: string; role?: string; transcript?: string }) => {
          if (m.type === "transcript" && m.transcript) {
            setCallState("live");
            setVoiceCaption(m.transcript);
          }
        });
        v.on("error", (e: unknown) => {
          const err = e as { type?: string; message?: string; error?: { message?: string } };
          if (err?.type === "audio-processing-setup-error" || err?.type === "audio-observer-setup-error") return;
          setVoiceError(err?.error?.message || err?.message || "Could not connect voice call.");
          setCallState("idle");
        });
        vapi.current = v;
      }
      const call = await vapi.current.start(agentInfo.assistantId, {
        variableValues: {
          businessName: agentInfo.businessName,
          agentName: agentInfo.agentName,
          customerName: "",
          company: "",
          city: "",
          notes: "Homepage Orb demo call.",
        },
      });
      if (call) setCallState("live");
    } catch (e) {
      setVoiceError(e instanceof Error ? e.message : "Microphone permission needed for Voice.");
      setCallState("idle");
    }
  }

  async function submitCallback(e: React.FormEvent) {
    e.preventDefault();
    setCbBusy(true);
    setCbMsg(null);
    try {
      const res = await fetch("/api/demo/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cbName, phone: cbPhone }),
      });
      const data = (await res.json()) as { ok: boolean; message: string };
      setCbMsg({ ok: res.ok && data.ok, text: data.message });
      if (res.ok && data.ok) {
        setCbPhone("");
        setCbName("");
      }
    } catch {
      setCbMsg({ ok: false, text: "Network error. Please try again." });
    } finally {
      setCbBusy(false);
    }
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || chatBusy) return;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text }]);
    setChatBusy(true);
    try {
      const res = await fetch("/api/demo/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const data = (await res.json()) as { reply?: string };
      setMessages((prev) => [...prev, { role: "assistant", text: data.reply || "Sorry, I couldn't answer that right now." }]);
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", text: "Connection error. Please try again." }]);
    } finally {
      setChatBusy(false);
    }
  }

  const orbScale = 1 + (callState === "live" ? Math.min(level, 1) * 0.14 : 0);

  return (
    <div className="rounded-[2rem] border border-blue-100/90 bg-white/95 p-6 shadow-[0_40px_80px_-40px_rgb(15_42_107/0.35)] backdrop-blur-xl sm:p-7">
      {/* ElevenLabs-style Chat | Voice segmented toggle */}
      <div className="mx-auto flex w-fit items-center gap-1 rounded-full bg-slate-100 p-1 text-xs font-bold">
        <button
          type="button"
          onClick={() => setTab("chat")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition-all cursor-pointer",
            tab === "chat" ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink",
          )}
        >
          <MessageSquare size={13} /> Chat
        </button>
        <button
          type="button"
          onClick={() => setTab("voice")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition-all cursor-pointer",
            tab === "voice" ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink",
          )}
        >
          <Mic size={13} /> Voice
        </button>
      </div>

      {tab === "voice" ? (
        <div className="mt-6 flex flex-col items-center text-center">
          {/* Animated Audio-Reactive Orb */}
          <div className="relative grid h-48 w-48 place-items-center sm:h-52 sm:w-52">
            <span
              className={cn(
                "absolute inset-2 rounded-full blur-xl transition-all duration-300",
                callState === "live"
                  ? "bg-gradient-to-tr from-sky-400/50 via-teal-300/50 to-blue-500/50"
                  : "bg-gradient-to-tr from-sky-300/30 via-emerald-200/30 to-blue-400/30",
              )}
              style={{ transform: `scale(${orbScale + 0.08})` }}
            />
            <div
              onClick={() => void toggleCall()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") void toggleCall(); }}
              aria-label={callState === "idle" ? "Start voice call with agent" : "End voice call"}
              className={cn(
                "relative h-40 w-40 cursor-pointer overflow-hidden rounded-full shadow-inner transition-transform duration-150 sm:h-44 sm:w-44",
                speaking && "ring-4 ring-sky-300/60",
              )}
              style={{
                transform: `scale(${orbScale})`,
                background:
                  "radial-gradient(circle at 30% 25%, #e0f7fa 0%, #67e8f9 22%, #38bdf8 48%, #34d399 74%, #1d4ed8 100%)",
              }}
            >
              <div
                className={cn(
                  "absolute inset-0 opacity-75 mix-blend-overlay",
                  callState !== "idle" ? "animate-spin" : "animate-pulse",
                )}
                style={{
                  animationDuration: callState !== "idle" ? "6s" : "4s",
                  background: "conic-gradient(from 0deg, transparent, rgba(255,255,255,0.65), transparent)",
                }}
              />
            </div>
          </div>

          <p className="mt-3 text-xs font-bold uppercase tracking-wider text-muted">
            {callState === "connecting"
              ? "Connecting to Ava…"
              : callState === "live"
                ? speaking
                  ? `${agentInfo.agentName} is speaking`
                  : "Listening to you…"
                : `${agentInfo.agentName} · ${agentInfo.industry}`}
          </p>

          {voiceCaption && (
            <p className="mt-2 line-clamp-2 max-w-xs rounded-2xl bg-blue-50/80 px-3.5 py-2 text-xs font-medium text-ink-2">
              “{voiceCaption}”
            </p>
          )}

          {/* Call Agent & Get a call buttons */}
          <div className="mt-6 flex items-center justify-center gap-6">
            <button
              type="button"
              onClick={() => void toggleCall()}
              className="group flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <span
                className={cn(
                  "grid h-12 w-12 place-items-center rounded-full shadow-md transition-transform group-hover:scale-105",
                  callState === "idle" ? "bg-slate-900 text-white" : "bg-rose-600 text-white",
                )}
              >
                {callState === "idle" ? <PhoneOutgoing size={19} /> : <PhoneOff size={19} />}
              </span>
              <span className="text-xs font-bold text-ink">{callState === "idle" ? "Call Agent" : "End Call"}</span>
            </button>

            <button
              type="button"
              onClick={() => { setShowCallback((v) => !v); setCbMsg(null); }}
              className="group flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <span className="grid h-12 w-12 place-items-center rounded-full bg-white text-ink shadow-md ring-1 ring-slate-200 transition-transform group-hover:scale-105">
                <PhoneIncoming size={19} />
              </span>
              <span className="text-xs font-bold text-ink">Get a call</span>
            </button>
          </div>

          {voiceError && (
            <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
              {voiceError}
            </p>
          )}

          {showCallback && (
            <form onSubmit={(e) => void submitCallback(e)} className="mt-4 w-full space-y-2 rounded-2xl bg-slate-50 p-3.5 text-left ring-1 ring-slate-200/80">
              <p className="text-xs font-bold text-ink">Get an instant AI callback</p>
              <input
                value={cbName}
                onChange={(e) => setCbName(e.target.value)}
                placeholder="Your name"
                className="input h-9 bg-white text-xs"
              />
              <div className="flex gap-2">
                <input
                  value={cbPhone}
                  onChange={(e) => setCbPhone(e.target.value)}
                  required
                  inputMode="tel"
                  placeholder="Phone (+91… or +1…)"
                  className="input h-9 flex-1 bg-white text-xs"
                />
                <button type="submit" disabled={cbBusy} className="btn btn-sm h-9 px-4 text-xs">
                  {cbBusy ? "Sending…" : "Call me"}
                </button>
              </div>
              {cbMsg && (
                <p className={cn("text-xs font-semibold", cbMsg.ok ? "text-emerald-700" : "text-rose-700")}>
                  {cbMsg.text}
                </p>
              )}
            </form>
          )}
        </div>
      ) : (
        <div className="mt-5 flex h-[340px] flex-col">
          <div ref={chatBox} className="scroll-thin flex-1 space-y-2.5 overflow-y-auto pr-1">
            {messages.map((m, i) => (
              <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <span
                  className={cn(
                    "max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed",
                    m.role === "user" ? "rounded-br-sm bg-primary text-white" : "rounded-bl-sm bg-slate-100 text-ink",
                  )}
                >
                  {m.text}
                </span>
              </div>
            ))}
            {chatBusy && (
              <div className="flex justify-start">
                <span className="rounded-2xl bg-slate-100 px-3.5 py-2 text-xs text-muted">Typing…</span>
              </div>
            )}
          </div>
          <form onSubmit={(e) => void sendChat(e)} className="mt-3 flex gap-2 border-t border-slate-100 pt-3">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask anything in English or Hindi…"
              className="input h-10 flex-1 text-xs"
            />
            <button type="submit" disabled={chatBusy} aria-label="Send message" className="btn h-10 w-10 rounded-xl p-0">
              <Send size={15} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
