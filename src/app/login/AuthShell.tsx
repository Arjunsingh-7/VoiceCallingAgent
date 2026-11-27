import Link from "next/link";
import { Building2, CheckCircle2, Globe2, PhoneCall, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/Logo";
import { INDUSTRIES, INDUSTRY_META } from "@/lib/industries";

const HIGHLIGHTS = [
  { icon: PhoneCall, text: "24/7 AI Inbound & Outbound Calling with instant fail-safe routing" },
  { icon: Globe2, text: "Natural Hindi, Hinglish, English & global multilingual voice switching" },
  { icon: Building2, text: "Built-in CRM Pipeline, Calendar History, Call Recordings & Follow-ups" },
];

/** BOL7-inspired split-screen SaaS authentication shell for Sign In, Sign Up, and optional 2FA. */
export function AuthShell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  if (wide) {
    return (
      <main className="flex min-h-svh items-center justify-center px-4 py-12">
        <div className="w-full max-w-[560px]">
          <div className="glass-strong rounded-[2rem] p-7 sm:p-10">
            <Link href="/" aria-label="MultiVoice home"><Logo /></Link>
            {children}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-8 sm:py-12">
      <div className="grid w-full max-w-[980px] overflow-hidden rounded-[2rem] shadow-2xl ring-1 ring-blue-100/80 lg:grid-cols-[1.05fr_1fr]">
        <aside className="relative hidden flex-col justify-between bg-gradient-to-br from-blue-700 via-blue-600 to-sky-500 p-10 text-white lg:flex">
          <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
          <div>
            <Link href="/" className="inline-flex items-center gap-2 rounded-2xl bg-white/15 px-3.5 py-2 text-sm font-extrabold tracking-tight text-white backdrop-blur">
              <PhoneCall size={18} /> MultiVoice AI CRM
            </Link>
            <h2 className="mt-7 text-3xl font-extrabold leading-tight tracking-tight">
              Human-like AI voice agents built for real business workflows.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-blue-100">
              Launch inbound receptionists, outbound campaigns, and live lead pipelines in minutes across any industry.
            </p>
            <ul className="mt-7 space-y-3.5 text-sm">
              {HIGHLIGHTS.map((h) => (
                <li key={h.text} className="flex items-start gap-3">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-white/20">
                    <h.icon size={14} />
                  </span>
                  <span className="text-blue-50">{h.text}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 border-t border-white/20 pt-5">
            <p className="text-[0.7rem] font-extrabold uppercase tracking-[0.16em] text-blue-100">Ready-to-use industry presets</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {INDUSTRIES.filter((k) => k !== "GENERAL").map((k) => (
                <span key={k} className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[0.72rem] font-bold text-white">
                  <CheckCircle2 size={11} /> {INDUSTRY_META[k].shortLabel}
                </span>
              ))}
            </div>
          </div>
        </aside>

        <div className="glass-strong flex flex-col justify-center p-7 sm:p-10">
          <Link href="/" aria-label="MultiVoice home"><Logo /></Link>
          {children}
          <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
            <ShieldCheck size={14} /> Fast, role-protected SaaS CRM workspace
          </p>
        </div>
      </div>
    </main>
  );
}
