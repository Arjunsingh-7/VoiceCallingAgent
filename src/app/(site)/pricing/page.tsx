import Link from "next/link";
import { ArrowRight, BadgeIndianRupee, Bell, Check, FileText, PhoneCall, ShieldCheck, Wallet } from "lucide-react";
import { breadcrumb, pageMetadata } from "@/lib/seo";
import { billingStepText, publicPricing } from "@/lib/public-pricing";
import { siteUrl } from "@/lib/site";
import { formatPaise } from "@/lib/wallet-math";
import { Cta, JsonLd, PageHero, Related, SiteFooter, SiteHeader } from "../_ui";

// Refreshed every 5 minutes: the per-minute price comes from Admin → Pricing.
export const revalidate = 300;
export const metadata = pageMetadata("pricing");

const INCLUDED = [
  "Phone line, natural voices and AI — no API keys",
  "Unlimited AI agents and team members",
  "Inbound answering and outbound campaigns",
  "Knowledge base: FAQs, price lists, PDFs",
  "CRM, call recordings and transcripts",
  "Conversation Intelligence and lead scoring",
  "Excel / CSV export and Google Sheets",
  "n8n, webhooks and REST API",
];

export default async function PricingPage() {
  const site = siteUrl();
  const price = await publicPricing();
  const rate = formatPaise(price.ratePaise);
  const welcome = price.welcomeCreditPaise > 0 ? formatPaise(price.welcomeCreditPaise) : "";
  const step = billingStepText(price.billingStepSeconds);
  const FAQ: [string, string][] = [
    ["How does the wallet work?", `It is prepaid. Recharge your wallet, and every call is charged ${rate} per minute of talk time (${step}) from the balance. There is no monthly fee and no contract.`],
    ["What counts as a billed minute?", "Only the time a call is connected — inbound, outbound and browser test calls alike. Calls that are not answered, busy lines and failed dials are free."],
    ["Do I need API keys or a telephony account?", "No. The phone line, the voices and the AI are included and managed by our team. You never sign up with a voice or telephony provider."],
    ["How can I pay?", `UPI, debit or credit card, netbanking or wallets through Razorpay. The smallest recharge is ${formatPaise(price.minRechargePaise)}${price.gstPercent ? `, plus ${price.gstPercent}% GST` : ""}; credit is added the moment the payment succeeds.`],
    ["What happens when my balance runs out?", "New calls pause and you get a low-balance email before that. Your agents, contacts, recordings and settings stay safe, and calling resumes as soon as you recharge."],
    ["Is there a free way to try it?", welcome ? `Yes. Every new workspace gets ${welcome} of welcome credit for real test calls, and you can chat with the demo agents on the website without an account.` : "Yes. Chat with the demo agents on the website without an account, then recharge any amount from the minimum to make real calls."],
    ["Do recharges expire?", "No. Your balance stays in your wallet until you use it, and every recharge and call is listed in your wallet statement."],
  ];

  return (
    <>
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "Product",
            name: "MultiVoice AI Voice Agents",
            description: "AI calling agents with CRM, Conversation Intelligence and automation, paid per minute from a prepaid wallet.",
            url: `${site}/pricing`,
            offers: { "@type": "Offer", name: "Pay as you go (per minute)", price: (price.ratePaise / 100).toFixed(2), priceCurrency: "INR", url: `${site}/signup` },
          },
          { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
          breadcrumb("pricing"),
        ]}
      />
      <SiteHeader current="pricing" />
      <main>
        <PageHero
          eyebrow={welcome ? `${welcome} welcome credit · no card needed` : "No monthly fee · no card needed to sign up"}
          title="One simple price: pay per minute"
          intro="No subscriptions, no API keys, no setup. Recharge your wallet with UPI or a card, and pay only for the minutes your AI agents talk."
        >
          <Link href="/signup" className="btn btn-lg mt-8">{welcome ? `Start free with ${welcome} credit` : "Create your free account"} <ArrowRight size={17} /></Link>
        </PageHero>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.15fr_1fr]">
            <div className="relative flex flex-col rounded-xl border border-primary bg-white p-6 ring-2 ring-primary/15 sm:p-8">
              <span className="absolute -top-3 left-6 rounded-md bg-primary px-2 py-0.5 text-xs font-semibold text-white">Everything included</span>
              <h2 className="flex items-center gap-2 text-lg font-semibold text-ink"><Wallet size={19} className="text-primary" /> Pay as you go</h2>
              <p className="text-sm text-muted">For every business, from one line to a full call centre</p>
              <p className="mt-5"><span className="text-5xl font-bold tracking-tight text-ink">{rate}</span> <span className="text-muted">/ minute</span></p>
              <p className="mt-1 text-xs text-muted">{step} · only connected talk time{price.gstPercent ? ` · + ${price.gstPercent}% GST on recharges` : ""}</p>
              <ul className="mt-6 grid flex-1 gap-2.5 text-sm text-ink-2 sm:grid-cols-2">
                {INCLUDED.map((f) => <li key={f} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-primary" /> {f}</li>)}
              </ul>
              <Link href="/signup" className="btn mt-7 w-full">{welcome ? `Start free with ${welcome} credit` : "Create your free account"}</Link>
            </div>

            <div className="flex flex-col rounded-xl border border-line bg-white p-6 sm:p-8">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-ink"><BadgeIndianRupee size={19} className="text-primary" /> Recharge your wallet</h2>
              <p className="text-sm text-muted">Pick an amount (or type your own) on the Wallet page. Minimum {formatPaise(price.minRechargePaise)}.</p>
              <ul className="mt-5 grid grid-cols-2 gap-3">
                {price.presetsPaise.map((p) => (
                  <li key={p} className="rounded-lg border border-line bg-subtle/40 px-3 py-3.5 text-center">
                    <span className="block text-xl font-bold text-ink">{formatPaise(p)}</span>
                    <span className="block text-xs text-muted">≈ {Math.floor(p / price.ratePaise).toLocaleString("en-IN")} minutes</span>
                  </li>
                ))}
              </ul>
              <ul className="mt-6 space-y-3 text-sm text-ink-2">
                <li className="flex gap-2.5"><PhoneCall size={16} className="mt-0.5 shrink-0 text-primary" /> Unanswered calls, busy lines and failed dials are free.</li>
                <li className="flex gap-2.5"><Bell size={16} className="mt-0.5 shrink-0 text-primary" /> Low-balance email before your calls pause.</li>
                <li className="flex gap-2.5"><FileText size={16} className="mt-0.5 shrink-0 text-primary" /> A full statement: every recharge and every call, to the paisa.</li>
                <li className="flex gap-2.5"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-primary" /> Secure payments by Razorpay — UPI, cards, netbanking.</li>
              </ul>
            </div>
          </div>
          <p className="mt-5 text-center text-sm text-muted">Need a dedicated number, custom voice or volume pricing? <Link href="/signup" className="font-semibold text-primary hover:underline">Create an account</Link> and talk to our team.</p>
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
        <Cta title="Hear it before you pay" body={welcome ? `Create an account and talk to your own agent in the browser today — ${welcome} of calls on us.` : "Create an account and talk to your own agent in the browser today."} />
      </main>
      <SiteFooter />
    </>
  );
}
