"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "motion/react";
import { ArrowUpRight, Loader2, MessageCircle, Mic, MicOff, Send, Volume2, VolumeX, X } from "lucide-react";
import { cn } from "@/lib/util";
import { OPEN_BOT_EVENT } from "./OpenBotButton";
import { microphoneAllowed, recognitionCtor, speak, type Recognition } from "./speech";
import s from "./landing.module.css";

export type BotAgent = {
  industry: string;
  label: string;
  agentName: string;
  business: string;
  greeting: string;
  greetingHi: string;
  suggestions: string[];
};

type Msg = { role: "bot" | "user"; text: string };
type State = { step: number | null; answers: Record<string, string>; lang?: "en" | "hi" };
type Lang = "auto" | "en" | "hi";

const TEASER_KEY = "mv-bot-teaser";

/**
 * The agent's reply: the AI brain (/api/demo/chat, grounded on the business facts, built-in FAQ bot as its
 * own fallback), and the built-in bot directly (/api/demo/ask) if that request fails.
 */
async function askAgent(industry: string, lang: Lang, state: State, history: { role: "bot" | "user"; text: string }[]): Promise<{ reply: string; state?: State }> {
  const messages = history.slice(-12).map((m) => ({ role: m.role === "bot" ? "assistant" : "user", content: m.text }));
  const message = history[history.length - 1]?.text ?? "";
  const tries: [string, unknown][] = [
    ["/api/demo/chat", { industry, lang, state, messages }],
    ["/api/demo/ask", { industry, lang, state, message }],
  ];
  let lastError = "The agent could not answer right now. Please try again.";
  for (const [url, body] of tries) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => ({}))) as { reply?: string; state?: State; error?: string };
      if (res.ok && data.reply) return { reply: data.reply, state: data.state };
      if (res.status === 429) throw new Error(data.error ?? "Too many messages. Please wait a few minutes.");
      if (data.error) lastError = data.error;
    } catch (e) {
      if (e instanceof Error && /Too many/.test(e.message)) throw e;
    }
  }
  throw new Error(lastError);
}

/**
 * Floating "talk to the bot" widget for the landing page. It chats with the demo agent's AI brain
 * (POST /api/demo/chat, built-in FAQ bot as fallback): example businesses, nothing stored. Voice input uses the browser's speech
 * recognition where the page allows the microphone; replies can be spoken with the device's voices.
 */
export function BotWidget({ agents, initial = "real_estate" }: { agents: BotAgent[]; initial?: string }) {
  const [open, setOpen] = useState(false);
  const [teaser, setTeaser] = useState(false);
  const [industry, setIndustry] = useState(agents.some((a) => a.industry === initial) ? initial : agents[0].industry);
  const agent = agents.find((a) => a.industry === industry) ?? agents[0];
  const [lang, setLang] = useState<Lang>("auto");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [state, setState] = useState<State>({ step: null, answers: {} });
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const [error, setError] = useState("");
  const rec = useRef<Recognition | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;

  useEffect(() => {
    setCanListen(Boolean(recognitionCtor()) && microphoneAllowed());
    window.speechSynthesis?.getVoices();
    const onOpen = (e: Event) => {
      const want = (e as CustomEvent<{ industry?: string }>).detail?.industry;
      if (want && agents.some((a) => a.industry === want)) setIndustry(want);
      setTeaser(false);
      setOpen(true);
    };
    window.addEventListener(OPEN_BOT_EVENT, onOpen);
    // A small greeting teaser once per browser session (never the full panel).
    let shown = false;
    try { shown = sessionStorage.getItem(TEASER_KEY) === "1"; } catch { /* storage blocked */ }
    const t = shown ? undefined : window.setTimeout(() => {
      setTeaser(true);
      try { sessionStorage.setItem(TEASER_KEY, "1"); } catch { /* storage blocked */ }
    }, 6000);
    return () => { window.removeEventListener(OPEN_BOT_EVENT, onOpen); if (t) window.clearTimeout(t); };
  }, [agents]);

  // New industry → fresh conversation that starts with that agent's greeting.
  useEffect(() => {
    window.speechSynthesis?.cancel();
    rec.current?.abort();
    setMsgs([{ role: "bot", text: lang === "hi" ? agent.greetingHi : agent.greeting }]);
    setState({ step: null, answers: {} });
    setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [industry]);

  // Switching language before the first question swaps the greeting too.
  useEffect(() => {
    setMsgs((m) => (m.length === 1 && m[0].role === "bot" ? [{ role: "bot", text: lang === "hi" ? agent.greetingHi : agent.greeting }] : m));
  }, [lang, agent.greeting, agent.greetingHi]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [msgs, thinking, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus({ preventScroll: true });
    else {
      window.speechSynthesis?.cancel();
      rec.current?.abort();
      // Return focus to the launcher once it is visible again (it is hidden on phones while the sheet is open).
      if (restoreFocus.current) { restoreFocus.current = false; requestAnimationFrame(() => launcher.current?.focus({ preventScroll: true })); }
    }
  }, [open]);

  useEffect(() => () => { window.speechSynthesis?.cancel(); rec.current?.abort(); }, []);

  const close = useCallback(() => {
    restoreFocus.current = true;
    setOpen(false);
  }, []);

  const send = useCallback(async (text: string) => {
    const message = text.trim().slice(0, 300);
    if (!message || thinking) return;
    setError("");
    setInput("");
    setMsgs((m) => [...m, { role: "user", text: message }]);
    setThinking(true);
    try {
      const data = await askAgent(industry, lang, stateRef.current, [...msgsRef.current, { role: "user", text: message }]);
      setState(data.state ?? { step: null, answers: {} });
      setMsgs((m) => [...m, { role: "bot", text: data.reply! }]);
      if (voiceOn) speak(data.reply, () => {}, () => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "The bot could not answer right now.");
    } finally {
      setThinking(false);
    }
  }, [industry, lang, thinking, voiceOn]);

  function toggleMic() {
    setError("");
    if (listening) return rec.current?.stop();
    const Ctor = recognitionCtor();
    if (!Ctor) return setError("Voice input isn't supported in this browser — type instead, or use the full demo in Chrome or Edge.");
    window.speechSynthesis?.cancel();
    const r = new Ctor();
    r.lang = lang === "hi" ? "hi-IN" : "en-IN";
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    let finalText = "";
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t;
        else interim += t;
      }
      setInput((finalText + interim).trim());
    };
    r.onerror = (e) => setError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "Microphone permission was refused. Type instead, or open the full demo." : e.error === "no-speech" ? "I didn't hear anything. Tap the mic and speak again." : `Voice input stopped (${e.error}).`);
    r.onend = () => { setListening(false); if (finalText.trim()) void send(finalText); };
    rec.current = r;
    try { r.start(); setListening(true); } catch { setListening(false); }
  }

  // Esc closes; Tab stays inside the panel while it is open.
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") { e.stopPropagation(); close(); return; }
    if (e.key !== "Tab" || !panel.current) return;
    const items = panel.current.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], input:not([disabled]), select");
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <AnimatePresence>
          {teaser && !open && (
            <m.div
              key="teaser"
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6 }}
              className={cn(s.glass, "fixed bottom-24 right-4 z-40 w-[min(18rem,calc(100vw-2rem))] rounded-2xl p-3.5 pr-9 text-sm text-white sm:right-6")}
            >
              <button type="button" onClick={() => setTeaser(false)} aria-label="Dismiss" className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"><X size={14} /></button>
              <button type="button" onClick={() => { setTeaser(false); setOpen(true); }} className="text-left">
                <span className="block font-semibold">Hi, I&apos;m {agent.agentName} 👋</span>
                <span className="mt-0.5 block text-[0.82rem] text-night-text">Ask me anything or say “book a visit” — in English or Hindi.</span>
              </button>
            </m.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {open && (
            <m.div
              key="panel"
              ref={panel}
              role="dialog"
              aria-modal="false"
              aria-label={`Chat with ${agent.agentName}, demo AI agent`}
              onKeyDown={onKeyDown}
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 380, damping: 32 }}
              className={cn(
                s.glass,
                "fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-2xl bg-night/80 text-white",
                "sm:inset-x-auto sm:bottom-24 sm:right-6 sm:h-[560px] sm:max-h-[calc(100dvh-8rem)] sm:w-[380px] sm:rounded-2xl",
              )}
            >
              <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
                <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#10b981,#064e3b)] font-bold">
                  {agent.agentName[0]}
                  <span className={cn(s.pulse, "absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-night")} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{agent.agentName} · {agent.business}</p>
                  <p className="truncate text-xs text-night-text">{listening ? "Listening…" : thinking ? "Typing…" : "AI agent demo · nothing is saved"}</p>
                </div>
                <button type="button" onClick={() => { if (voiceOn) window.speechSynthesis?.cancel(); setVoiceOn(!voiceOn); }} aria-pressed={voiceOn} aria-label={voiceOn ? "Mute spoken replies" : "Speak replies aloud"} className="grid h-9 w-9 place-items-center rounded-full text-white/80 hover:bg-white/10 hover:text-white">
                  {voiceOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
                </button>
                <button type="button" onClick={close} aria-label="Close chat" className="grid h-9 w-9 place-items-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"><X size={18} /></button>
              </div>

              <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
                <div role="tablist" aria-label="Choose an industry agent" className={cn(s.noBar, "flex min-w-0 flex-1 gap-1.5 overflow-x-auto")}>
                  {agents.map((a) => (
                    <button key={a.industry} type="button" role="tab" aria-selected={a.industry === industry} onClick={() => setIndustry(a.industry)}
                      className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors", a.industry === industry ? "bg-accent text-night" : "bg-white/5 text-night-text ring-1 ring-white/10 hover:text-white")}>
                      {a.label}
                    </button>
                  ))}
                </div>
                <div role="group" aria-label="Language" className="flex shrink-0 rounded-full bg-white/5 p-0.5 ring-1 ring-white/10">
                  {(["auto", "en", "hi"] as const).map((l) => (
                    <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} className={cn("rounded-full px-2 py-0.5 text-[0.7rem] font-semibold", lang === l ? "bg-white text-night" : "text-night-text hover:text-white")}>
                      {l === "auto" ? "Auto" : l === "en" ? "EN" : "हिं"}
                    </button>
                  ))}
                </div>
              </div>

              <ol ref={list} aria-live="polite" className="scroll-thin min-h-[220px] flex-1 space-y-2.5 overflow-y-auto px-4 py-4">
                {msgs.map((msg, i) => (
                  <m.li key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cn("flex", msg.role === "user" ? "justify-end" : "justify-start")}>
                    <span className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 text-[0.88rem] leading-relaxed", msg.role === "user" ? "rounded-br-md bg-primary text-white" : "rounded-bl-md bg-white/10 text-white ring-1 ring-white/10")}>{msg.text}</span>
                  </m.li>
                ))}
                {thinking && (
                  <li className="flex"><span className={cn(s.dots, "inline-flex items-center gap-1 rounded-2xl rounded-bl-md bg-white/10 px-3.5 py-3 text-white/70")} aria-label={`${agent.agentName} is typing`}><span /><span /><span /></span></li>
                )}
              </ol>

              <div className="border-t border-white/10 p-3">
                <div className={cn(s.noBar, "mb-2 flex gap-1.5 overflow-x-auto")}>
                  {agent.suggestions.map((q) => (
                    <button key={q} type="button" disabled={thinking} onClick={() => void send(q)} className="shrink-0 rounded-full bg-accent/10 px-3 py-1 text-xs font-semibold text-accent ring-1 ring-accent/25 hover:bg-accent/20">{q}</button>
                  ))}
                </div>
                <form onSubmit={(e) => { e.preventDefault(); void send(input); }} className="flex items-center gap-2">
                  {canListen ? (
                    <button type="button" onClick={toggleMic} disabled={thinking} aria-pressed={listening} aria-label={listening ? "Stop listening" : "Speak your message"}
                      className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors", listening ? "bg-rose-500 text-white" : "bg-white/10 text-white hover:bg-white/20")}>
                      {listening ? <MicOff size={17} /> : <Mic size={17} />}
                    </button>
                  ) : (
                    <Link href="/demo" aria-label="Use your voice on the full demo page" title="Voice input is on the full demo page" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"><Mic size={17} /></Link>
                  )}
                  <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} maxLength={300} aria-label="Your message"
                    placeholder={listening ? "Listening…" : `Message ${agent.agentName}…`}
                    className="h-10 min-w-0 flex-1 rounded-full border border-white/15 bg-white/5 px-4 text-[0.88rem] text-white placeholder:text-white/40 focus:border-accent/60 focus:outline-none" />
                  <button type="submit" disabled={thinking || !input.trim()} aria-label="Send" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-night disabled:opacity-50">
                    {thinking ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  </button>
                </form>
                {error && <p role="alert" className="mt-2 text-xs font-semibold text-rose-300">{error}</p>}
                <div className="mt-2 flex items-center justify-between text-[0.7rem] text-night-text">
                  <span>Example business · real calls use your own FAQ</span>
                  <Link href="/demo" className="inline-flex items-center gap-0.5 font-semibold text-accent hover:underline">Full demo <ArrowUpRight size={12} /></Link>
                </div>
              </div>
            </m.div>
          )}
        </AnimatePresence>

        <m.button
          ref={launcher}
          type="button"
          onClick={() => { setTeaser(false); setOpen((o) => !o); }}
          aria-expanded={open}
          aria-label={open ? "Close the chat bot" : "Open the chat bot"}
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.94 }}
          className={cn("fixed bottom-5 right-4 z-50 grid h-14 w-14 place-items-center rounded-full bg-[linear-gradient(135deg,#10b981,#047857)] text-white shadow-[0_18px_40px_-12px_rgb(16_185_129/0.7)] ring-1 ring-white/20 sm:right-6", open && "hidden sm:grid")}
        >
          {!open && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-accent/25 [animation-duration:2.4s] motion-reduce:hidden" />}
          {open ? <X size={22} /> : <MessageCircle size={24} className="relative" />}
        </m.button>
      </MotionConfig>
    </LazyMotion>
  );
}
