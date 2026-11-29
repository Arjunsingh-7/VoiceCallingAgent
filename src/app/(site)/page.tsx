import Link from "next/link";
import {
  ArrowRight, ArrowUpRight, BookOpen, Building2, Check, GraduationCap, Hammer, HeartPulse, Home as HomeIcon,
  Megaphone, PhoneIncoming, PhoneOutgoing, Plane, Rocket, Shapes, ShieldCheck, Sparkles, UserPlus, Wallet,
} from "lucide-react";
import { billingStepText, publicPricing } from "@/lib/public-pricing";
import { formatPaise } from "@/lib/wallet-math";
import { greeting } from "@/lib/demo-bot";
import { DEMO_INDUSTRIES, DEMO_PROFILES } from "@/lib/demo-content";
import { industryOf } from "@/lib/industries";
import { PAGES, breadcrumb, pageMetadata } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { cn } from "@/lib/util";
import { JsonLd, SiteFooter, SiteHeader } from "./_ui";
import { Reveal } from "./Reveal";
import { BotWidget, type BotAgent } from "./_landing/BotWidget";
import { OpenBotButton } from "./_landing/OpenBotButton";
import { ProductTour } from "./_landing/ProductTour";
import s from "./_landing/landing.module.css";

// Static, refreshed hourly so the per-minute price from Admin → Pricing shows up without a redeploy.
export const revalidate = 3600;
export const metadata = pageMetadata("home");

const SHORT: Record<string, string> = {
  real_estate: "Real estate", travel: "Travel", healthcare: "Clinic", household: "Home services", field_services: "Field service", marketing: "Marketing", education: "Education",
};

function Heading({ eyebrow, title, lead, center = false }: { eyebrow: string; title: string; lead?: string; center?: boolean }) {
  return (
    <div className={center ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      <p className="text-sm font-semibold text-accent">{eyebrow}</p>
      <h2 className="mt-2 text-[1.75rem] font-bold leading-[1.15] tracking-[-0.03em] text-white sm:text-[2.25rem]">{title}</h2>
      {lead && <p className="mt-4 text-[1.02rem] leading-relaxed text-night-text">{lead}</p>}
    </div>
  );
}

function HeroWave() {
  const bars = [18, 34, 52, 30, 64, 44, 80, 58, 36, 70, 92, 60, 40, 76, 50, 28, 62, 86, 54, 38, 68, 46, 24, 56, 72, 42, 30, 48, 20, 36, 58, 26];
  return (
    <div aria-hidden className={cn(s.wave, s.heroWave, "mx-auto h-20 max-w-xl justify-center sm:h-24")}>
      {bars.map((h, i) => (
        <span key={i} className={i % 7 === 3 ? "bg-accent" : "bg-[#10b981]"} style={{ height: `${h}%`, animationDelay: `${(i % 10) * 0.09}s` }} />
      ))}
    </div>
  );
}

const FACTS = [
  ["24/7", "Calls answered, every day"],
  ["< 1 s", "To find an answer in your documents"],
  ["3", "Languages: English, Hindi, Hinglish"],
  ["8", "Ready industry agents + your own"],
];

const JOBS = [
  { icon: PhoneIncoming, title: "Inbound AI receptionist", body: "Picks up on the first ring at any hour, answers from your documents and books the caller in.", href: "/inbound-call-answering" },
  { icon: PhoneOutgoing, title: "Outbound calling", body: "Calls consented leads inside your calling hours, retries missed calls and respects every opt-out.", href: "/outbound-calling" },
  { icon: BookOpen, title: "Answers from your data", body: "Reads your FAQs, price lists, sheets and long PDFs, and replies with the exact fact asked for.", href: "/features" },
];

const INDUSTRIES = [
  { id: "real_estate", icon: Building2, name: "Real estate", text: "Qualifies buyers and renters, books site visits.", href: "/solutions/real-estate-ai-voice-agent" },
  { id: "travel", icon: Plane, name: "Travel agencies", text: "Trip briefs, package questions, expert consultations.", href: "/solutions/travel-agency-ai-voice-agent" },
  { id: "healthcare", icon: HeartPulse, name: "Doctors & clinics", text: "Appointments and reminders, emergencies routed to 112 first.", href: "/solutions/doctor-appointment-ai-receptionist" },
  { id: "household", icon: HomeIcon, name: "Household services", text: "Cleaning, plumbing, electrical and pest-control visits.", href: "/solutions/household-services-booking-ai" },
  { id: "field_services", icon: Hammer, name: "Field services", text: "Installations, AMC and repair jobs with warranty details.", href: "/solutions/field-service-booking-ai-agent" },
  { id: "marketing", icon: Megaphone, name: "Marketing agencies", text: "Qualifies prospects by goal and budget, books discovery calls.", href: "/solutions/marketing-agency-ai-voice-agent" },
  { id: "education", icon: GraduationCap, name: "Education & coaching", text: "Course enquiries, demo classes and admission counselling.", href: "/demo?industry=education" },
  { id: "custom", icon: Shapes, name: "Your own service", text: "Write the role, goals and questions for any other business.", href: "/signup" },
];

const STEPS = [
  { icon: UserPlus, title: "Create your workspace", body: "Sign up free, pick a ready industry agent (or describe your own) and choose its voice. No API keys, no provider accounts." },
  { icon: BookOpen, title: "Train your agent", body: "Upload your FAQ, price list or brochure and test it in the browser. We connect your business phone number for you." },
  { icon: Rocket, title: "Recharge & go live", body: "Top up your wallet with UPI or a card. Your agent answers and calls — you pay only for the minutes it talks." },
];

const INTEGRATIONS = ["n8n", "Google Sheets", "Excel & CSV", "Webhooks", "REST API", "Zapier & Make", "WhatsApp (via n8n)", "HubSpot (via n8n)", "Zoho CRM (via n8n)", "Slack (via n8n)", "Email alerts", "Razorpay (UPI & cards)"];

const faq = (rate: string, welcome: string): [string, string][] => [
  ["Does the agent really speak Hindi and Hinglish?", "Yes. On calls the agent follows the caller's language — English, Hindi or a mix — and writes Hindi in Devanagari so the voice pronounces it naturally."],
  ["Do I need my own API keys or a telephony account?", "No. Phone lines, natural voices and the AI are all included and managed by our team. You sign up, train your agent and recharge your wallet — nothing to configure."],
  ["How does billing work?", `It is prepaid: recharge your wallet with UPI, cards or netbanking, and every call is charged ${rate} per minute from it. No monthly fee, no lock-in${welcome ? `, and a ${welcome} welcome credit to try real calls` : ""}.`],
  ["Can it handle many calls at once?", "Yes. Several calls run at the same time, and the outbound dialer respects the line limit you set for your workspace."],
  ["Is my data separate from other businesses?", "Yes. Every workspace is isolated: a new account starts empty and can never see another account's contacts, calls or recordings."],
  ["Can I download recordings and export to Excel?", "Yes. Recordings play and download from each call page, and contacts, calls and extracted answers export to Excel or CSV — or sync to Google Sheets and n8n automatically."],
];

export default async function Home() {
  const price = await publicPricing();
  const rate = formatPaise(price.ratePaise);
  const welcome = price.welcomeCreditPaise > 0 ? formatPaise(price.welcomeCreditPaise) : "";
  const FAQ = faq(rate, welcome);
  const site = siteUrl();
  const bots: BotAgent[] = DEMO_INDUSTRIES.map((id) => {
    const p = DEMO_PROFILES[id];
    return { industry: id, label: SHORT[id] ?? id, agentName: industryOf(id).agentName, business: p.business, greeting: greeting(id, "en"), greetingHi: greeting(id, "hi"), suggestions: p.suggestions };
  });
  const demoIds = new Set<string>(DEMO_INDUSTRIES);

  return (
    <>
      <JsonLd
        data={[
          { "@context": "https://schema.org", "@type": "Organization", name: "MultiVoice", url: site, logo: `${site}/logo.svg` },
          { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "MultiVoice Calling Agent", applicationCategory: "BusinessApplication", operatingSystem: "Web", url: site, description: PAGES.home.description },
          { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
          breadcrumb("home"),
        ]}
      />
      <SiteHeader current="home" />
      <main className="overflow-x-clip bg-night text-white">
        {/* Hero */}
        <section className="relative overflow-hidden px-4 pb-14 pt-14 text-center sm:px-6 sm:pt-20">
          <div aria-hidden className={cn(s.grid, "absolute inset-0")} />
          <div aria-hidden className={cn(s.orb, "-left-24 top-10 h-72 w-72 bg-emerald-500/25")} />
          <div aria-hidden className={cn(s.orb, "-right-20 top-40 h-80 w-80 bg-teal-400/15")} style={{ animationDelay: "-6s" }} />
          <div className="relative">
            <p className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3.5 py-1.5 text-xs font-semibold text-accent">
              <Sparkles size={13} /> AI voice agents in English, Hindi &amp; Hinglish
            </p>
            <h1 className="mx-auto mt-6 max-w-4xl text-[2.4rem] font-bold leading-[1.06] tracking-[-0.04em] text-white sm:text-[3.4rem] lg:text-[4rem]">
              Every call answered.<br className="hidden sm:block" /> <span className="bg-[linear-gradient(90deg,#6ee7b7,#34d399,#a7f3d0)] bg-clip-text text-transparent">Like a person would.</span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-[1.05rem] leading-relaxed text-night-text sm:text-lg">
              MultiVoice puts a natural-sounding AI agent on every line of your business. It answers from your own documents, books
              appointments, calls back leads, verifies every answer and sends the results to your CRM, Excel and n8n.
            </p>
            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <Link href="/signup" className="btn btn-lg">{welcome ? `Start free with ${welcome} credit` : "Create your free account"} <ArrowRight size={18} /></Link>
              <OpenBotButton className="btn btn-lg btn-outline-white" />
            </div>
            <p className="mt-4 text-xs text-night-text">No API keys, no setup · prepaid wallet, pay only {rate}/min of talk time</p>
          </div>
          <Reveal delay={0.1} className="relative mt-10">
            <HeroWave />
          </Reveal>
        </section>

        {/* Product tour */}
        <section id="tour" aria-labelledby="tour-title" className="relative px-4 pb-20 sm:px-6">
          <div className="mx-auto max-w-5xl">
            <div className="mb-8 text-center">
              <p className="text-sm font-semibold text-accent">Product tour</p>
              <h2 id="tour-title" className="mt-2 text-[1.75rem] font-bold leading-[1.15] tracking-[-0.03em] sm:text-[2.25rem]">The whole platform in 30 seconds</h2>
            </div>
            <ProductTour />
          </div>
        </section>

        {/* Facts */}
        <section className="border-y border-white/10 bg-night-2">
          <dl className="mx-auto grid max-w-6xl grid-cols-2 px-4 sm:px-6 lg:grid-cols-4 lg:divide-x lg:divide-white/10">
            {FACTS.map(([n, t]) => (
              <div key={t} className="px-2 py-8 text-center lg:px-6">
                <dt className="sr-only">{t}</dt>
                <dd className="text-[2rem] font-bold leading-none tracking-[-0.03em] text-white sm:text-[2.4rem]">{n}</dd>
                <dd className="mt-2 text-sm text-night-text">{t}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* What it does */}
        <section className="py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <Heading eyebrow="What it does" title="One agent, three jobs your team never has time for" lead="They share the same knowledge, the same contacts and the same dashboard." />
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {JOBS.map((j, i) => (
                <Reveal key={j.title} delay={i * 0.06}>
                  <Link href={j.href} className={cn(s.glass, "group block h-full rounded-2xl p-6 transition-transform hover:-translate-y-0.5")}>
                    <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent/12 text-accent"><j.icon size={22} /></span>
                    <h3 className="mt-4 text-lg font-bold text-white">{j.title}</h3>
                    <p className="mt-2 leading-relaxed text-night-text">{j.body}</p>
                    <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-white group-hover:text-accent">Learn more <ArrowUpRight size={15} /></span>
                  </Link>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Industries */}
        <section className="bg-night-2 py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <Heading eyebrow="Industries" title="Ready-made agents — or build your own" lead="Each agent knows its industry's questions, rules and booking flow. Try any of them in the chat bot." />
              <Link href="/solutions" className="btn btn-outline-white">All solutions <ArrowRight size={16} /></Link>
            </div>
            <ul className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {INDUSTRIES.map((ind) => (
                <li key={ind.id} className={cn(s.glass, "flex flex-col rounded-2xl p-4 sm:p-5")}>
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/12 text-accent"><ind.icon size={20} /></span>
                  <Link href={ind.href} className="mt-3 font-semibold text-white hover:text-accent">{ind.name}</Link>
                  <p className="mt-1 flex-1 text-[0.8rem] leading-relaxed text-night-text sm:text-sm">{ind.text}</p>
                  {demoIds.has(ind.id) ? (
                    <OpenBotButton industry={ind.id} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
                      Talk to {industryOf(ind.id).agentName} <ArrowRight size={14} />
                    </OpenBotButton>
                  ) : (
                    <Link href="/signup" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">Create your agent <ArrowRight size={14} /></Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* How it works */}
        <section className="py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <Heading center eyebrow="How it works" title="Live in minutes — no API keys, no setup" />
            <div className="relative mt-12">
              <div aria-hidden className="absolute left-[16%] right-[16%] top-7 hidden h-px bg-[linear-gradient(90deg,transparent,rgb(110_231_183/0.5),transparent)] md:block" />
              <ol className="relative grid gap-8 md:grid-cols-3 md:gap-4">
                {STEPS.map((st, i) => (
                  <li key={st.title} className="text-center">
                    <Reveal delay={i * 0.1}>
                      <span className="relative mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-accent/30 bg-night text-accent shadow-[0_0_40px_-10px_rgb(110_231_183/0.6)]"><st.icon size={22} /></span>
                      <p className="mt-4 text-xs font-bold uppercase tracking-widest text-accent">Step {i + 1}</p>
                      <h3 className="mt-1 text-lg font-bold">{st.title}</h3>
                      <p className="mx-auto mt-2 max-w-xs leading-relaxed text-night-text">{st.body}</p>
                    </Reveal>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* Integrations */}
        <section aria-labelledby="int-title" className="border-y border-white/10 bg-night-2 py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <p id="int-title" className="text-center text-sm font-semibold text-night-text">Sends every call to the tools your team already uses</p>
          </div>
          <div className={cn(s.marqueeWrap, "relative mt-6 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_10%,#000_90%,transparent)] motion-reduce:hidden")}>
            <div className={s.marquee}>
              {[0, 1].map((copy) => (
                <ul key={copy} aria-hidden={copy === 1 || undefined} className="flex shrink-0 gap-3 pr-3">
                  {INTEGRATIONS.map((n) => (
                    <li key={n} className="whitespace-nowrap rounded-full border border-white/12 bg-white/[0.04] px-4 py-2 text-sm font-semibold text-white/85">{n}</li>
                  ))}
                </ul>
              ))}
            </div>
          </div>
          <ul className="mx-auto mt-6 hidden max-w-4xl flex-wrap justify-center gap-2 px-4 motion-reduce:flex">
            {INTEGRATIONS.map((n) => <li key={n} className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-sm font-semibold text-white/85">{n}</li>)}
          </ul>
          <p className="mt-6 text-center text-xs text-night-text"><Link href="/integrations" className="font-semibold text-accent hover:underline">See all integrations</Link> · names are trademarks of their owners</p>
        </section>

        {/* Pricing teaser */}
        <section className="py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <Heading center eyebrow="Pricing" title="Prepaid wallet. Pay only for talk time." lead="No monthly fee and no API keys: every feature, unlimited agents and team members. Recharge when you like — calls are charged per minute from your wallet." />
            <div className="mt-10 grid gap-4 md:grid-cols-[1.1fr_1fr]">
              <div className={cn(s.glass, "relative flex flex-col rounded-2xl p-6 ring-1 ring-accent/60 sm:p-8")}>
                <span className="absolute -top-3 left-6 rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-night">Everything included</span>
                <p className="flex items-center gap-2 font-bold text-white"><Wallet size={18} className="text-accent" /> Pay as you go</p>
                <p className="mt-4"><span className="text-5xl font-bold tracking-tight text-white">{rate}</span><span className="text-night-text"> / minute</span></p>
                <p className="mt-1 text-sm text-night-text">{billingStepText(price.billingStepSeconds)}{price.gstPercent ? ` · + ${price.gstPercent}% GST on recharges` : ""}</p>
                <ul className="mt-6 grid flex-1 gap-2 sm:grid-cols-2">
                  {["Phone line, voice & AI included", "Unlimited agents & team members", "Inbound + outbound calling", "CRM, recordings & Excel export", "Conversation Intelligence", "n8n, Sheets, webhooks & API"].map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-white/85"><Check size={15} className="mt-0.5 shrink-0 text-accent" /> {f}</li>
                  ))}
                </ul>
                <Link href="/signup" className="btn mt-7">{welcome ? `Start free with ${welcome} credit` : "Create your free account"}</Link>
              </div>
              <div className={cn(s.glass, "flex flex-col rounded-2xl p-6 sm:p-8")}>
                <p className="font-bold text-white">Recharge in seconds</p>
                <p className="mt-1 text-sm text-night-text">UPI, cards or netbanking. Minimum {formatPaise(price.minRechargePaise)}.</p>
                <ul className="mt-5 grid grid-cols-2 gap-3">
                  {price.presetsPaise.map((p) => (
                    <li key={p} className="rounded-xl border border-white/12 bg-white/[0.04] px-3 py-3 text-center">
                      <span className="block text-lg font-bold text-white">{formatPaise(p)}</span>
                      <span className="block text-xs text-night-text">≈ {Math.floor(p / price.ratePaise).toLocaleString("en-IN")} min</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-5 text-sm text-night-text">Low-balance alerts by email, and a full statement of every recharge and every call.</p>
              </div>
            </div>
            <p className="mt-5 text-center text-sm text-night-text"><Link href="/pricing" className="font-semibold text-accent hover:underline">See pricing details</Link> · secure payments by Razorpay</p>
          </div>
        </section>

        {/* FAQ */}
        <section className="bg-night-2 py-20">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
            <div>
              <Heading eyebrow="FAQ" title="Questions people ask before they start" />
              <p className="mt-5 flex items-center gap-2 text-sm text-night-text"><ShieldCheck size={16} className="text-accent" /> <Link href="/security" className="font-semibold text-white hover:text-accent">How we protect your data</Link></p>
            </div>
            <div className="divide-y divide-white/10 border-y border-white/10">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-white [&::-webkit-details-marker]:hidden">
                    {q}
                    <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/5 text-accent transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 leading-relaxed text-night-text">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="panel-brand relative overflow-hidden rounded-2xl px-6 py-12 sm:px-12 sm:py-14">
              <div aria-hidden className={cn(s.orb, "-right-10 -top-16 h-64 w-64 bg-white/15")} />
              <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
                <div className="max-w-xl">
                  <h2 className="text-[1.8rem] font-bold leading-tight tracking-[-0.03em] sm:text-[2.2rem]">Let your agent take tonight’s calls.</h2>
                  <p className="mt-3 text-white/85">Create a workspace, upload one document and hear your agent answer from it in minutes — no keys, no setup.</p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <Link href="/signup" className="btn btn-lg btn-white">Start free <ArrowRight size={17} /></Link>
                  <OpenBotButton className="btn btn-lg btn-outline-white" />
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
      <BotWidget agents={bots} />
    </>
  );
}
