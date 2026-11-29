import Link from "next/link";
import { ArrowLeft, BrainCircuit, FileSpreadsheet, Lock, PhoneIncoming, PhoneOutgoing, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/Logo";
import { TRIAL_DAYS } from "@/lib/billing/plans";
import s from "./auth.module.css";

const OVERVIEW = [
  { icon: PhoneIncoming, title: "Answers every call, 24/7", body: "An AI receptionist on your number answers from your own FAQ and books visits." },
  { icon: PhoneOutgoing, title: "Calls your leads", body: "Outbound campaigns with consent, Do-Not-Call and calling hours built in." },
  { icon: BrainCircuit, title: "Understands the conversation", body: "Captures every answer, checks it, and scores the lead hot, warm or cold." },
  { icon: FileSpreadsheet, title: "Data where you work", body: "CRM, Excel export, Google Sheets, n8n and webhooks — recordings included." },
  { icon: ShieldCheck, title: "Private by design", body: "Each workspace is isolated; API keys are encrypted and never shown again." },
];

const BARS = [0.0, 0.15, 0.3, 0.1, 0.45, 0.2, 0.6, 0.35, 0.05, 0.5, 0.25, 0.4, 0.15, 0.55, 0.3];

/** Split-screen auth layout: project overview on the left (desktop), the form card on the right. */
export function AuthShell({ children, title, intro }: { children: React.ReactNode; title?: string; intro?: string }) {
  return (
    <main className="grid min-h-svh grid-cols-1 bg-[#f4f7f5] lg:grid-cols-[1.05fr_1fr]">
      <section className="panel-brand relative m-3 hidden overflow-hidden rounded-2xl p-10 lg:flex lg:flex-col lg:justify-between xl:p-12">
        <span aria-hidden className={s.glow} style={{ width: 360, height: 360, top: -80, right: -60, background: "#10b981" }} />
        <span aria-hidden className={s.glow} style={{ width: 300, height: 300, bottom: -90, left: -40, background: "#6ee7b7", animationDelay: "-6s" }} />
        <div className="relative flex items-center justify-between">
          <Link href="/" aria-label="MultiVoice home"><Logo light /></Link>
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">{TRIAL_DAYS}-day free trial</span>
        </div>

        <div className="relative max-w-lg">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent">MultiVoice · AI voice agents</p>
          <h2 className="mt-3 text-[2rem] font-bold leading-[1.15] tracking-[-0.03em] xl:text-[2.3rem]">
            One platform for every inbound and outbound business call.
          </h2>
          <div className={`${s.wave} mt-6 text-accent`} aria-hidden>
            {BARS.map((d, i) => <span key={i} style={{ animationDelay: `${-d * 2}s` }} />)}
          </div>
          <ul className="mt-7 space-y-4">
            {OVERVIEW.map(({ icon: Icon, title: t, body }) => (
              <li key={t} className="flex gap-3.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 ring-1 ring-white/15"><Icon size={18} className="text-accent" /></span>
                <span>
                  <span className="block text-[0.95rem] font-semibold text-white">{t}</span>
                  <span className="block text-sm leading-relaxed text-white/70">{body}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-7 flex flex-wrap gap-2 text-xs font-semibold text-white/80">
            {["9 industries + custom", "OpenAI · Claude · Gemini · Groq", "Twilio · Vonage · Telnyx · SIP", "English & Hindi"].map((t) => (
              <span key={t} className="rounded-full bg-white/[0.07] px-3 py-1.5 ring-1 ring-white/10">{t}</span>
            ))}
          </div>
        </div>

        <p className="relative flex items-center gap-2 text-xs text-white/55"><Lock size={13} /> Encrypted keys · per-workspace data isolation · audit trail</p>
      </section>

      <section className="flex min-w-0 items-start justify-center px-4 py-10 sm:px-8 lg:items-center">
        <div className="w-full max-w-[480px]">
          <div className="mb-4 flex items-center justify-between gap-3">
            <Link href="/" aria-label="MultiVoice home" className="lg:hidden"><Logo /></Link>
            <Link href="/" className="btn btn-ghost ml-auto h-9 px-3 text-xs font-semibold">
              <ArrowLeft size={14} /> Homepage
            </Link>
          </div>
          <p className="mb-6 text-sm text-muted lg:hidden">AI voice agents that answer, call, qualify and book — for any business.</p>
          {title && <h1 className="text-[1.75rem] font-bold leading-tight tracking-[-0.025em] text-ink">{title}</h1>}
          {intro && <p className="mt-2 text-[0.95rem] text-muted">{intro}</p>}
          {children}
        </div>
      </section>
    </main>
  );
}
