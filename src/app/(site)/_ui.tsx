import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, Menu, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/Logo";
import { PAGES, type PageKey } from "@/lib/seo";
import { SOLUTIONS } from "@/lib/solutions";

type NavKey = PageKey | "solutions";
const NAV: { key: NavKey; href: string; label: string }[] = [
  { key: "solutions", href: "/solutions", label: "Solutions" },
  { key: "demo", href: "/demo", label: "Live demo" },
  { key: "pricing", href: "/pricing", label: "Pricing" },
  { key: "features", href: "/features", label: "Features" },
  { key: "inbound", href: "/inbound-call-answering", label: "AI receptionist" },
  { key: "integrations", href: "/integrations", label: "Integrations" },
  { key: "security", href: "/security", label: "Security" },
  { key: "faq", href: "/faq", label: "FAQ" },
];

/** Structured data, escaped so text can never close the script tag. */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

/** Dark premium header (#071C16) without client JavaScript; the phone menu is a <details> element. */
export function SiteHeader({ current }: { current: NavKey }) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-night/95 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:h-[72px] sm:px-6">
        <Link href="/" aria-label="MultiVoice home"><Logo light size={34} /></Link>
        <nav aria-label="Main" className="hidden items-center gap-0.5 text-[0.9rem] font-medium text-night-text lg:flex">
          {NAV.map((n) => (
            <Link
              key={n.key}
              href={n.href}
              aria-current={current === n.key ? "page" : undefined}
              className={`rounded-lg px-3 py-2 transition-colors ${current === n.key ? "bg-white/10 font-semibold text-white" : "hover:bg-white/5 hover:text-white"}`}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login" className="btn btn-outline-white btn-sm hidden sm:inline-flex">Sign in</Link>
          <Link href="/signup" className="btn btn-sm">Get started</Link>
          <details className="relative lg:hidden">
            <summary className="grid h-10 w-10 cursor-pointer place-items-center rounded-lg text-white ring-1 ring-white/20" aria-label="Menu"><Menu size={19} /></summary>
            <nav aria-label="Mobile" className="absolute right-0 top-12 w-64 rounded-xl border border-white/10 bg-night-2 p-2 shadow-2xl">
              {NAV.map((n) => (
                <Link key={n.key} href={n.href} className={`block rounded-lg px-3 py-2.5 text-sm font-semibold ${current === n.key ? "bg-white/10 text-accent" : "text-night-text hover:bg-white/5 hover:text-white"}`}>
                  {n.label}
                </Link>
              ))}
              <Link href="/login" className="mt-1 block rounded-lg px-3 py-2.5 text-sm font-semibold text-accent hover:bg-white/5">Sign in</Link>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}

/** Dark corporate footer (#071C16): brand, three link columns, bottom bar. */
export function SiteFooter() {
  const col = (title: string, keys: PageKey[]) => (
    <div>
      <p className="text-sm font-semibold text-white">{title}</p>
      <ul className="mt-4 space-y-2.5 text-sm">
        {keys.map((k) => (
          <li key={k}><Link href={PAGES[k].path} className="text-night-text transition-colors hover:text-white">{k === "inbound" ? "AI receptionist" : k === "outbound" ? "Outbound campaigns" : PAGES[k].nav}</Link></li>
        ))}
      </ul>
    </div>
  );
  return (
    <footer className="bg-night text-night-text">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo light />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-night-text">AI voice agents with their own CRM, for teams that cannot afford to miss a call or a follow-up.</p>
          <Link href="/signup" className="btn btn-sm mt-5">Get started <ArrowRight size={14} /></Link>
        </div>
        <div>
          <p className="text-sm font-semibold text-white">Solutions</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            {SOLUTIONS.map((x) => <li key={x.slug}><Link href={`/solutions/${x.slug}`} className="text-night-text transition-colors hover:text-white">{x.nav}</Link></li>)}
          </ul>
        </div>
        {col("Product", ["demo", "pricing", "features", "inbound", "outbound", "integrations", "security"])}
        <div>
          <p className="text-sm font-semibold text-white">Support</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link href="/faq" className="text-night-text hover:text-white">FAQ</Link></li>
            <li><Link href="/login" className="text-night-text hover:text-white">Sign in</Link></li>
            <li><Link href="/signup" className="text-night-text hover:text-white">Create an account</Link></li>
            <li><a href="/.well-known/security.txt" className="text-night-text hover:text-white">Report a security issue</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-night-text/80 sm:px-6">
          <p>© {new Date().getFullYear()} MultiVoice Calling Agent. All rights reserved.</p>
          <p className="flex items-center gap-1.5"><ShieldCheck size={13} /> Calls are placed only to contacts with recorded consent.</p>
        </div>
      </div>
    </footer>
  );
}

export function PageHero({ eyebrow, title, intro, children }: { eyebrow: string; title: React.ReactNode; intro: string; children?: React.ReactNode }) {
  return (
    <section className="bg-night text-white">
      <div className="mx-auto max-w-6xl px-4 pb-14 pt-12 sm:px-6 md:pb-16 md:pt-16">
        <p className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3 py-1 text-xs font-semibold text-accent">{eyebrow}</p>
        <h1 className="mt-4 max-w-4xl text-[2.1rem] font-bold leading-[1.1] tracking-[-0.035em] text-white sm:text-5xl">{title}</h1>
        <p className="mt-5 max-w-3xl text-base leading-relaxed text-night-text sm:text-lg">{intro}</p>
        {children}
      </div>
    </section>
  );
}

export function Section({ id, title, lead, children }: { id?: string; title: string; lead?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mx-auto max-w-6xl scroll-mt-20 px-4 py-12 sm:px-6">
      <h2 className="max-w-3xl text-[1.4rem] font-bold tracking-[-0.025em] sm:text-2xl">{title}</h2>
      {lead && <p className="mt-3 max-w-3xl leading-relaxed text-muted">{lead}</p>}
      <div className="mt-7">{children}</div>
    </section>
  );
}

export function FeatureGrid({ items, cols = 3 }: { items: { icon: LucideIcon; title: string; body: string }[]; cols?: 2 | 3 | 4 }) {
  const grid = cols === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : cols === 2 ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3";
  return (
    <div className={`grid gap-4 ${grid}`}>
      {items.map((f) => (
        <article key={f.title} className="glass card-hover rounded-xl p-5">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary-soft text-primary"><f.icon size={20} /></span>
          <h3 className="mt-4 font-bold">{f.title}</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.body}</p>
        </article>
      ))}
    </div>
  );
}

export function Prose({ children }: { children: React.ReactNode }) {
  return <div className="glass max-w-none space-y-4 rounded-xl p-6 text-[0.95rem] leading-relaxed text-ink-2 sm:p-8 [&_h3]:pt-2 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-ink">{children}</div>;
}

export function Cta({ title, body }: { title: string; body: string }) {
  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="panel-brand relative overflow-hidden rounded-xl px-6 py-12 text-center sm:px-10">
        <h2 className="relative text-2xl font-bold tracking-[-0.03em] sm:text-3xl">{title}</h2>
        <p className="relative mx-auto mt-3 max-w-xl text-white/85">{body}</p>
        <div className="relative mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/signup" className="btn btn-lg btn-white">Start free <ArrowRight size={17} /></Link>
          <Link href="/faq" className="btn btn-lg btn-outline-white">Read the FAQ</Link>
        </div>
      </div>
    </section>
  );
}

/** Links to the other pages at the end of each page (internal linking, no repeated copy). */
export function Related({ keys }: { keys: PageKey[] }) {
  return (
    <section className="mx-auto max-w-6xl px-4 pb-6 sm:px-6">
      <h2 className="text-lg font-bold">Keep reading</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {keys.map((k) => (
          <Link key={k} href={PAGES[k].path} className="glass card-hover rounded-xl p-4">
            <p className="font-bold text-ink">{PAGES[k].nav === "Inbound" ? "AI receptionist" : PAGES[k].nav === "Outbound" ? "Outbound campaigns" : PAGES[k].nav}</p>
            <p className="mt-1 text-sm text-muted">{PAGES[k].teaser} →</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
