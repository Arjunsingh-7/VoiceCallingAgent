import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Building2, Hammer, HeartPulse, Home, Megaphone, Plane, type LucideIcon } from "lucide-react";
import { siteUrl } from "@/lib/site";
import { SOLUTIONS } from "@/lib/solutions";
import { JsonLd, SiteFooter, SiteHeader } from "../_ui";

export const dynamic = "force-static";
export const metadata: Metadata = {
  title: { absolute: "AI Voice Agents by Industry: Real Estate, Travel, Clinics & More" },
  description: "Ready-made AI phone agents for real estate, travel agencies, clinics, home services, field services and marketing agencies.",
  keywords: ["AI voice agents by industry", "industry phone agent templates", "vertical AI receptionist"],
  alternates: { canonical: "/solutions" },
  openGraph: { type: "website", url: "/solutions", title: "AI Voice Agents by Industry", images: [{ url: "/opengraph-image", width: 1200, height: 630 }] },
};

const ICONS: Record<string, LucideIcon> = { real_estate: Building2, travel: Plane, healthcare: HeartPulse, household: Home, field_services: Hammer, marketing: Megaphone };

export default function SolutionsIndex() {
  const site = siteUrl();
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "ItemList", itemListElement: SOLUTIONS.map((s, i) => ({ "@type": "ListItem", position: i + 1, url: `${site}/solutions/${s.slug}`, name: s.h1 })) }} />
      <SiteHeader current="solutions" />
      <main className="bg-canvas">
        <section className="bg-night text-white">
          <div className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6">
            <p className="text-sm font-semibold text-accent">Solutions</p>
            <h1 className="mt-3 max-w-3xl text-[2.2rem] font-bold leading-[1.1] tracking-[-0.035em] text-white sm:text-5xl">An agent that already knows your industry</h1>
            <p className="mt-5 max-w-2xl text-[1.05rem] leading-relaxed text-night-text">Pick a template after you sign in: the agent arrives with the right questions, the details to record, the booking it makes and the safety rules for your business. Your own documents and instructions do the rest.</p>
          </div>
        </section>
        <section className="mx-auto grid max-w-6xl gap-5 px-4 py-14 sm:grid-cols-2 sm:px-6 lg:grid-cols-3">
          {SOLUTIONS.map((s) => {
            const Icon = ICONS[s.industry];
            return (
              <Link key={s.slug} href={`/solutions/${s.slug}`} className="group rounded-xl border border-line bg-white p-7 transition-all hover:-translate-y-1 hover:shadow-[0_24px_48px_-24px_rgb(16_24_40/0.35)]">
                <span className="grid h-14 w-14 place-items-center rounded-xl bg-primary-soft text-primary transition-colors group-hover:bg-primary group-hover:text-white"><Icon size={26} /></span>
                <h2 className="mt-5 text-xl font-bold text-ink">{s.nav}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">{s.description}</p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-primary">See the {s.nav.toLowerCase()} agent <ArrowRight size={15} /></span>
              </Link>
            );
          })}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
