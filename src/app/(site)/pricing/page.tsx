import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { PAID_PLAN_IDS, PLANS, TRIAL_DAYS, formatInr, formatUsd } from "@/lib/billing/plans";
import { breadcrumb, pageMetadata } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { Cta, JsonLd, PageHero, Related, SiteFooter, SiteHeader } from "../_ui";

export const dynamic = "force-static";
export const metadata = pageMetadata("pricing");

const FAQ: [string, string][] = [
  ["Do I need a card for the free trial?", `No. Every new account gets ${TRIAL_DAYS} days with every feature, no card needed. Choose a plan any time during or after the trial.`],
  ["What happens when the trial ends?", "Your data stays safe. Agents, the dialer and integrations pause until you choose a plan, and start again as soon as the payment is confirmed."],
  ["How can I pay?", "In India with UPI, debit or credit card, netbanking or wallets through Razorpay. International customers pay by card through Stripe. Plans renew automatically."],
  ["Are call minutes included?", "No. Calls run on your own Vapi and Twilio accounts, so you pay them directly at their rates. MultiVoice charges only for the software."],
  ["Can I cancel?", "Yes, any time from Billing. Your plan stays active until the end of the period you paid for."],
  ["Is there a yearly discount?", "Yes: paying yearly costs the same as 10 months — two months free."],
];

export default function PricingPage() {
  const site = siteUrl();
  return (
    <>
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "Product",
            name: "MultiVoice AI Voice Agents",
            description: "AI calling agents with CRM, Conversation Intelligence and automation.",
            url: `${site}/pricing`,
            offers: PAID_PLAN_IDS.map((id) => ({ "@type": "Offer", name: PLANS[id].name, price: PLANS[id].inr.monthly, priceCurrency: "INR", url: `${site}/signup` })),
          },
          { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
          breadcrumb("pricing"),
        ]}
      />
      <SiteHeader current="pricing" />
      <main>
        <PageHero eyebrow={`${TRIAL_DAYS}-day free trial · no card needed`} title="Simple plans that grow with your calls" intro="Try every feature free for two weeks. Then pick the plan that fits your team — pay by UPI, card or netbanking.">
          <Link href="/signup" className="btn btn-lg mt-8">Start free trial <ArrowRight size={17} /></Link>
        </PageHero>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {PAID_PLAN_IDS.map((id) => {
              const p = PLANS[id];
              return (
                <div key={id} className={`relative flex flex-col rounded-xl border bg-white p-6 ${p.popular ? "border-primary ring-2 ring-primary/15" : "border-line"}`}>
                  {p.popular && <span className="absolute -top-3 left-6 rounded-md bg-primary px-2 py-0.5 text-xs font-semibold text-white">Most popular</span>}
                  <h2 className="text-lg font-semibold text-ink">{p.name}</h2>
                  <p className="text-sm text-muted">{p.tagline}</p>
                  <p className="mt-5"><span className="text-4xl font-bold tracking-tight text-ink">{formatInr(p.inr.monthly)}</span> <span className="text-sm text-muted">/ month</span></p>
                  <p className="mt-1 text-xs text-muted">{formatInr(p.inr.yearly)} / year · or {formatUsd(p.usd.monthly)} / month internationally</p>
                  <ul className="mt-5 flex-1 space-y-2.5 text-sm text-ink-2">
                    {p.features.map((f) => <li key={f} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-primary" /> {f}</li>)}
                  </ul>
                  <Link href="/signup" className={`btn mt-6 w-full ${p.popular ? "" : "btn-ghost"}`}>Start {TRIAL_DAYS}-day free trial</Link>
                </div>
              );
            })}
          </div>
          <p className="mt-5 text-center text-sm text-muted">Prices exclude GST where applicable. Voice minutes are billed by your own Vapi and Twilio accounts.</p>
        </section>

        <section className="mx-auto max-w-4xl px-4 pb-6 sm:px-6">
          <h2 className="text-2xl font-bold tracking-[-0.02em]">Billing questions</h2>
          <div className="mt-4 space-y-3">
            {FAQ.map(([q, a]) => (
              <details key={q} className="glass group rounded-xl px-5 py-4">
                <summary className="flex cursor-pointer items-center justify-between gap-4 font-semibold">{q}<span className="text-xl text-primary transition-transform group-open:rotate-45">+</span></summary>
                <p className="mt-2 text-sm leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>
        <Related keys={["demo", "features", "faq"]} />
        <Cta title="Hear it before you pay" body="Create an account and talk to your own agent in the browser today — free for 14 days." />
      </main>
      <SiteFooter />
    </>
  );
}
