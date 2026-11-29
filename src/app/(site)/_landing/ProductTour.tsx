"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m, useReducedMotion } from "motion/react";
import { BrainCircuit, LayoutDashboard, PhoneCall, Pause, Play, Users, Workflow } from "lucide-react";
import { cn } from "@/lib/util";
import { AutomationScreen, CrmScreen, DashboardScreen, IntelligenceScreen, LiveCallsScreen } from "./TourScreens";
import s from "./landing.module.css";

const STEP_MS = 4500;

const SCREENS = [
  { id: "dashboard", icon: LayoutDashboard, tab: "Dashboard", url: "app/overview", caption: "Every call, minute and booking at a glance — with week-on-week change.", Screen: DashboardScreen },
  { id: "live", icon: PhoneCall, tab: "Live calls", url: "app/live", caption: "Watch calls as they happen: who is talking, which agent, and the live transcript.", Screen: LiveCallsScreen },
  { id: "crm", icon: Users, tab: "CRM & leads", url: "app/leads", caption: "Every caller becomes a contact. Leads move to Qualified and Booked on their own.", Screen: CrmScreen },
  { id: "intel", icon: BrainCircuit, tab: "Intelligence", url: "app/intelligence", caption: "Your questions are asked, answers verified against the transcript, and the lead is scored.", Screen: IntelligenceScreen },
  { id: "auto", icon: Workflow, tab: "Automation", url: "app/automations", caption: "Results flow to n8n, Google Sheets, webhooks and Excel the moment a call ends.", Screen: AutomationScreen },
] as const;

/** The animated product-tour box on the landing page: a browser frame cycling through five mini screens. */
export function ProductTour() {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  const [hover, setHover] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const [docVisible, setDocVisible] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const touch = useRef<number | null>(null);
  const paused = hover || userPaused || !inView || !docVisible || Boolean(reduce);

  // Only run while the box is on screen and the tab is visible.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    const onVis = () => setDocVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => { io.disconnect(); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  useEffect(() => {
    if (paused) return;
    const t = window.setTimeout(() => setI((n) => (n + 1) % SCREENS.length), STEP_MS);
    return () => window.clearTimeout(t);
  }, [i, paused]);

  const go = useCallback((n: number) => setI((n + SCREENS.length) % SCREENS.length), []);
  const cur = SCREENS[i];

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <div
          ref={root}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          onFocus={() => setHover(true)}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setHover(false); }}
          className={cn("relative", paused && s.paused)}
          style={{ ["--tour-ms" as string]: `${STEP_MS}ms` }}
        >
          {/* Tabs */}
          <div role="tablist" aria-label="Product tour" className={cn(s.noBar, "-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 md:justify-center")}>
            {SCREENS.map((sc, n) => (
              <button
                key={sc.id}
                id={`tour-tab-${sc.id}`}
                role="tab"
                type="button"
                aria-selected={n === i}
                aria-controls="tour-panel"
                onClick={() => go(n)}
                className={cn(
                  "relative shrink-0 overflow-hidden rounded-full px-3.5 py-2 text-[0.8rem] font-semibold transition-colors",
                  n === i ? "bg-white/12 text-white ring-1 ring-accent/40" : "bg-white/[0.04] text-night-text ring-1 ring-white/10 hover:text-white",
                )}
              >
                <span className="relative z-10 inline-flex items-center gap-1.5"><sc.icon size={15} /> {sc.tab}</span>
                {n === i && !reduce && <span key={`${i}-${userPaused}`} aria-hidden className={cn(s.progress, "absolute inset-x-0 bottom-0 h-0.5 bg-accent")} />}
              </button>
            ))}
          </div>

          {/* Browser frame */}
          <div className={cn(s.glass, "relative overflow-hidden rounded-2xl")}>
            <div className="flex items-center gap-3 border-b border-white/10 bg-white/[0.03] px-4 py-2.5">
              <span className="flex gap-1.5" aria-hidden>
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
              </span>
              <span className="min-w-0 flex-1 truncate rounded-md bg-white/5 px-3 py-1 text-center font-mono text-[0.7rem] text-night-text">multivoice.app/{cur.url}</span>
              <button type="button" onClick={() => setUserPaused((p) => !p)} aria-label={userPaused ? "Play the tour" : "Pause the tour"} aria-pressed={userPaused}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-night-text hover:bg-white/10 hover:text-white">
                {userPaused ? <Play size={14} /> : <Pause size={14} />}
              </button>
            </div>
            <div
              id="tour-panel"
              role="tabpanel"
              aria-labelledby={`tour-tab-${cur.id}`}
              aria-live={paused ? "polite" : "off"}
              className="relative h-[330px] p-3 sm:h-[360px] sm:p-5"
              onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
              onTouchEnd={(e) => {
                if (touch.current === null) return;
                const dx = e.changedTouches[0].clientX - touch.current;
                touch.current = null;
                if (Math.abs(dx) > 45) go(i + (dx < 0 ? 1 : -1));
              }}
            >
              <AnimatePresence mode="wait" initial={false}>
                <m.div
                  key={cur.id}
                  className="h-full"
                  initial={{ opacity: 0, y: 14, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.985 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                >
                  <cur.Screen />
                </m.div>
              </AnimatePresence>
            </div>
          </div>

          <div className="mx-auto mt-4 flex max-w-2xl items-start justify-center gap-3 text-center">
            <AnimatePresence mode="wait" initial={false}>
              <m.p key={cur.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }} className="text-[0.95rem] text-night-text">
                <span className="font-semibold text-white">{cur.tab}.</span> {cur.caption}
              </m.p>
            </AnimatePresence>
          </div>
          <p className="mt-2 text-center text-[0.7rem] text-white/35">Sample data for illustration.</p>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
