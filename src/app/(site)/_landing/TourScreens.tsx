"use client";

import { m } from "motion/react";
import { ArrowDownToLine, BadgeCheck, Bot, CalendarCheck, Check, FileSpreadsheet, PhoneIncoming, PhoneOutgoing, Sheet, Sparkles, Webhook, Workflow } from "lucide-react";
import { cn } from "@/lib/util";
import s from "./landing.module.css";

/*
 * Five mini product screens for the landing "product tour" box. Pure HTML/CSS + Motion (transform, opacity
 * and SVG stroke only). Numbers and names are illustrative sample data, labelled as such in the tour.
 */

const ease = [0.22, 1, 0.36, 1] as const;
const rise = (i: number) => ({ initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, delay: 0.08 * i, ease } });

function Tile({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("rounded-xl border border-white/10 bg-white/[0.04] p-3", className)}>{children}</div>;
}

function Bars({ n = 22, className, color = "bg-accent" }: { n?: number; className?: string; color?: string }) {
  return (
    <div aria-hidden className={cn(s.wave, className)}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={color} style={{ animationDelay: `${((i * 37) % 11) * 0.08}s`, opacity: 0.55 + ((i * 13) % 5) * 0.1 }} />
      ))}
    </div>
  );
}

/* 1 — Dashboard */
const AREA = "M0,80 C30,70 50,74 80,58 C110,42 130,52 160,40 C190,28 210,36 240,22 C270,10 290,18 320,8";
export function DashboardScreen() {
  const kpis = [
    ["Total calls", "1,284", "+18%"],
    ["Answer rate", "97.2%", "+3.1%"],
    ["AI minutes", "6,410", "+22%"],
    ["Conversion", "31%", "+5%"],
  ];
  return (
    <div className="grid h-full grid-rows-[auto_1fr] gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {kpis.map(([k, v, d], i) => (
          <m.div key={k} {...rise(i)}>
            <Tile>
              <p className="text-[0.65rem] font-medium uppercase tracking-wider text-night-text">{k}</p>
              <p className="mt-1 text-lg font-bold text-white sm:text-xl">{v}</p>
              <p className="text-[0.68rem] font-semibold text-accent">{d} vs last week</p>
            </Tile>
          </m.div>
        ))}
      </div>
      <m.div {...rise(4)} className="min-h-0">
        <Tile className="flex h-full flex-col">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-white">Calls activity</p>
            <p className="flex items-center gap-3 text-[0.65rem] text-night-text">
              <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-sky-400" /> Inbound</span>
              <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-accent" /> Outbound</span>
            </p>
          </div>
          <svg viewBox="0 0 320 90" preserveAspectRatio="none" className="mt-2 min-h-0 w-full flex-1" aria-hidden>
            <defs>
              <linearGradient id="tour-area" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#6ee7b7" stopOpacity="0.35" />
                <stop offset="1" stopColor="#6ee7b7" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[22, 44, 66].map((y) => <line key={y} x1="0" x2="320" y1={y} y2={y} stroke="rgb(255 255 255 / 0.06)" />)}
            <m.path d={`${AREA} L320,90 L0,90 Z`} fill="url(#tour-area)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.7 }} />
            <m.path d={AREA} fill="none" stroke="#6ee7b7" strokeWidth="2.2" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, delay: 0.3, ease }} />
            <m.path d="M0,86 C40,80 70,84 100,72 C140,58 170,66 200,54 C240,40 270,50 320,34" fill="none" stroke="#38bdf8" strokeWidth="1.8" strokeOpacity="0.9" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, delay: 0.5, ease }} />
          </svg>
        </Tile>
      </m.div>
    </div>
  );
}

/* 2 — Live calls */
const LINES: [string, string][] = [
  ["Caller", "Hi, do you have 2 BHK flats near the metro?"],
  ["Riya (AI)", "Yes! Nestvara Heights has 2 BHKs from ₹62 lakh, 400 m from the metro."],
  ["Caller", "Can I visit the site on Saturday?"],
  ["Riya (AI)", "Done — Saturday at 11 am is booked. I'm texting you the details now."],
];
export function LiveCallsScreen() {
  const calls = [
    { who: "+91 98••• ••210", agent: "Riya · Real estate", dir: "in", time: "02:14" },
    { who: "+91 87••• ••903", agent: "Kabir · Field service", dir: "out", time: "00:48" },
    { who: "+91 99••• ••457", agent: "Diya · Education", dir: "in", time: "01:05" },
  ];
  return (
    <div className="grid h-full grid-rows-[auto_1fr] gap-3 sm:grid-cols-[0.9fr_1.1fr] sm:grid-rows-1">
      <div className="space-y-2">
        {calls.map((c, i) => (
          <m.div key={c.who} {...rise(i)}>
            <Tile className={cn("flex items-center gap-3", i === 0 && "border-accent/40 bg-accent/[0.07]", i === 2 && "hidden sm:flex")}>
              <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", c.dir === "in" ? "bg-sky-400/15 text-sky-300" : "bg-accent/15 text-accent")}>
                {c.dir === "in" ? <PhoneIncoming size={15} /> : <PhoneOutgoing size={15} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-white">{c.who}</p>
                <p className="truncate text-[0.68rem] text-night-text">{c.agent}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="inline-flex items-center gap-1 text-[0.65rem] font-semibold text-accent"><span className={cn(s.pulse, "relative h-1.5 w-1.5 rounded-full bg-accent")} /> Live</span>
                <span className="font-mono text-[0.68rem] text-night-text">{c.time}</span>
              </div>
            </Tile>
          </m.div>
        ))}
        <m.div {...rise(3)} className="hidden sm:block"><Tile><Bars n={34} className="h-8" /></Tile></m.div>
      </div>
      <m.div {...rise(2)} className="min-h-0">
        <Tile className="h-full">
          <div className="mb-2 flex items-center justify-between gap-2"><p className="text-[0.65rem] font-semibold uppercase tracking-wider text-night-text">Live transcript</p><span className="sm:hidden"><Bars n={14} className="h-4" /></span></div>
          <ul className="space-y-2">
            {LINES.map(([who, t], i) => (
              <m.li key={i} initial={{ opacity: 0, x: who === "Caller" ? -8 : 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5 + i * 0.75, duration: 0.4 }}
                className={cn("max-w-[92%] rounded-xl px-2.5 py-1.5 text-[0.72rem] leading-snug", i >= 2 && "hidden sm:block", who === "Caller" ? "bg-white/[0.06] text-white" : "ml-auto bg-accent/15 text-accent")}>
                <span className="block text-[0.6rem] font-semibold opacity-70">{who}</span>{t}
              </m.li>
            ))}
          </ul>
        </Tile>
      </m.div>
    </div>
  );
}

/* 3 — CRM & leads */
const TEMP: Record<string, string> = { Hot: "bg-rose-400/15 text-rose-300", Warm: "bg-amber-400/15 text-amber-300", Cold: "bg-sky-400/15 text-sky-300" };
export function CrmScreen() {
  const cols: { title: string; items: [string, string, string][] }[] = [
    { title: "New", items: [["Aman S.", "2 BHK · Noida", "Warm"], ["Priya K.", "Goa trip · 4 pax", "Cold"]] },
    { title: "Qualified", items: [["Rahul M.", "AC service · Pune", "Hot"], ["Neha G.", "JEE batch", "Warm"]] },
    { title: "Booked", items: [["Dr. visit · Ravi", "Sat 11:00", "Hot"], ["Site visit · Isha", "Sun 16:00", "Hot"]] },
  ];
  return (
    <div className="grid h-full grid-cols-3 gap-2">
      {cols.map((c, ci) => (
        <div key={c.title} className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] p-2">
          <p className="mb-2 flex items-center justify-between px-1 text-[0.68rem] font-semibold text-white">{c.title}<span className="rounded-full bg-white/10 px-1.5 text-[0.6rem] text-night-text">{c.items.length + ci}</span></p>
          <div className="space-y-2">
            {c.items.map(([n, d, t], i) => (
              <m.div key={n} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + ci * 0.25 + i * 0.12, duration: 0.45, ease }}
                className="rounded-lg border border-white/10 bg-night/70 p-2">
                <p className="truncate text-[0.72rem] font-semibold text-white">{n}</p>
                <p className="truncate text-[0.62rem] text-night-text">{d}</p>
                <span className={cn("mt-1.5 inline-block rounded-full px-1.5 py-0.5 text-[0.58rem] font-bold", TEMP[t])}>{t}</span>
              </m.div>
            ))}
            {ci === 2 && (
              <m.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.3 }} className="flex items-center gap-1 rounded-lg bg-accent/10 p-1.5 text-[0.6rem] font-semibold text-accent">
                <CalendarCheck size={12} /> <span className="truncate">Auto-booked by AI</span>
              </m.div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

/* 4 — Conversation Intelligence */
export function IntelligenceScreen() {
  const qs: [string, string][] = [
    ["Budget", "₹60–65 lakh"],
    ["Location", "Sector 62, Noida"],
    ["Move-in timeline", "Within 3 months"],
    ["Home loan", "Already approved"],
    ["Site visit", "Sat, 11:00 AM"],
  ];
  const score = 82;
  const C = 2 * Math.PI * 34;
  return (
    <div className="grid h-full grid-rows-[1fr_auto] gap-3 sm:grid-cols-[1.3fr_0.7fr] sm:grid-rows-1">
      <Tile className="min-h-0 overflow-hidden">
        <p className="mb-2 flex items-center gap-1.5 text-[0.65rem] font-semibold uppercase tracking-wider text-night-text"><Sparkles size={12} className="text-accent" /> Questions answered on the call</p>
        <ul className="space-y-1.5">
          {qs.map(([q, a], i) => (
            <m.li key={q} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.35 }} className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-2 py-1.5">
              <m.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.45 + i * 0.35, type: "spring", stiffness: 500, damping: 22 }} className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-accent text-night"><Check size={10} strokeWidth={3.5} /></m.span>
              <span className="w-24 shrink-0 truncate text-[0.68rem] text-night-text sm:w-28">{q}</span>
              <span className="min-w-0 flex-1 truncate text-[0.72rem] font-semibold text-white">{a}</span>
              <m.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 + i * 0.35 }} className="hidden shrink-0 items-center gap-0.5 rounded-full bg-sky-400/10 px-1.5 py-0.5 text-[0.58rem] font-bold text-sky-300 min-[420px]:inline-flex"><BadgeCheck size={10} /> Verified</m.span>
            </m.li>
          ))}
        </ul>
      </Tile>
      <Tile className="flex items-center gap-3 sm:flex-col sm:justify-center sm:gap-0 sm:text-center">
        <div className="relative h-14 w-14 shrink-0 sm:h-24 sm:w-24">
          <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90" aria-hidden>
            <circle cx="40" cy="40" r="34" fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="7" />
            <m.circle cx="40" cy="40" r="34" fill="none" stroke="#6ee7b7" strokeWidth="7" strokeLinecap="round" strokeDasharray={C}
              initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - score / 100) }} transition={{ duration: 1.6, delay: 0.4, ease }} />
          </svg>
          <span className="absolute inset-0 grid place-items-center text-lg font-bold text-white sm:text-2xl">{score}</span>
        </div>
        <div className="min-w-0 sm:mt-2">
          <p className="text-xs font-semibold text-white">Lead score <span className="ml-1 rounded-full bg-rose-400/15 px-2 py-0.5 text-[0.65rem] font-bold text-rose-300 sm:ml-0 sm:mt-1 sm:inline-block">Hot lead</span></p>
          <p className="mt-1 text-[0.62rem] leading-snug text-night-text sm:mt-2">Next: sales team confirms the visit</p>
        </div>
      </Tile>
    </div>
  );
}

/* 5 — Automation */
export function AutomationScreen() {
  const outs = [
    { icon: Workflow, label: "n8n workflow", sub: "answer.verified" },
    { icon: Sheet, label: "Google Sheets", sub: "Row added" },
    { icon: Webhook, label: "Webhook", sub: "Signed · 200 OK" },
  ];
  return (
    <div className="relative grid h-full grid-cols-[minmax(0,0.85fr)_14px_minmax(0,1fr)_22px_minmax(0,1.15fr)] items-center sm:grid-cols-[minmax(0,0.85fr)_28px_minmax(0,1fr)_40px_minmax(0,1.1fr)]">
      <m.div {...rise(0)}>
        <Tile className="px-1.5 text-center sm:px-3">
          <PhoneIncoming size={18} className="mx-auto text-sky-300" />
          <p className="mt-1 text-[0.7rem] font-semibold text-white">Call ended</p>
          <p className="text-[0.6rem] text-night-text">call.ended</p>
        </Tile>
      </m.div>
      <svg className="h-3 w-full" viewBox="0 0 10 2" preserveAspectRatio="none" aria-hidden>
        <path d="M0,1 L10,1" className={s.flow} stroke="#6ee7b7" strokeWidth="1.5" fill="none" vectorEffect="non-scaling-stroke" />
      </svg>
      <m.div {...rise(1)}>
        <Tile className="border-accent/40 bg-accent/[0.08] px-1.5 text-center sm:px-3">
          <Bot size={18} className="mx-auto text-accent" />
          <p className="mt-1 text-[0.7rem] font-semibold text-white">AI extracts &amp; verifies</p>
          <p className="text-[0.6rem] text-night-text">5 answers · score 82</p>
        </Tile>
      </m.div>
      <svg className="h-[154px] w-full self-center" viewBox="0 0 20 154" preserveAspectRatio="none" aria-hidden>
        {[23, 77, 131].map((y) => (
          <path key={y} d={`M0,77 C10,77 10,${y} 20,${y}`} className={s.flow} stroke="#6ee7b7" strokeOpacity="0.75" strokeWidth="1.5" fill="none" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <div className="space-y-2">
        {outs.map((o, i) => (
          <m.div key={o.label} {...rise(2 + i)}>
            <Tile className="flex h-[46px] items-center gap-2 p-2">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/10 text-white"><o.icon size={14} /></span>
              <span className="min-w-0">
                <span className="block truncate text-[0.68rem] font-semibold text-white">{o.label}</span>
                <span className="block truncate text-[0.58rem] text-accent">{o.sub}</span>
              </span>
            </Tile>
          </m.div>
        ))}
      </div>
      <m.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.4, duration: 0.45 }}
        className="absolute bottom-0 left-0 flex items-center gap-2 rounded-xl border border-white/10 bg-night/90 px-3 py-2 text-[0.68rem] text-white shadow-xl">
        <FileSpreadsheet size={15} className="text-accent" /> leads-this-week.xlsx <ArrowDownToLine size={13} className="text-night-text" />
      </m.div>
    </div>
  );
}
