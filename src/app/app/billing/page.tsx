import type { Metadata } from "next";
import { CalendarClock, CreditCard, ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { PAID_PLAN_IDS, PLANS, entitlement, formatInr, formatUsd } from "@/lib/billing/plans";
import { publicBillingConfig } from "@/lib/billing/provider-config";
import { prisma } from "@/lib/db";
import { ADMINS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { formatDate } from "@/lib/util";
import { AutoRefresh } from "../_components/AutoRefresh";
import { Badge, Card, CardHeader, PageTitle, type Tone } from "../_components/ui";
import { openStripePortal } from "./actions";
import { CancelButton } from "./CancelButton";
import { PlanPicker, type PlanCard } from "./PlanPicker";

export const metadata: Metadata = { title: "Billing" };

const STATE: Record<string, { label: string; tone: Tone }> = {
  trial: { label: "Free trial", tone: "emerald" },
  active: { label: "Active", tone: "green" },
  canceled: { label: "Cancelled — active until period end", tone: "amber" },
  grace: { label: "Payment failed", tone: "orange" },
  expired: { label: "Expired", tone: "red" },
  complimentary: { label: "Complimentary", tone: "indigo" },
};

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ paid?: string; error?: string; canceled?: string }> }) {
  const user = await requireUser(ADMINS);
  const sp = await searchParams;
  const s = await getSettings(user.orgId);
  const org = await prisma.organization.findUnique({
    where: { id: user.orgId },
    select: { plan: true, subscriptionStatus: true, trialEndsAt: true, currentPeriodEnd: true, usePlatformKeys: true, billingProvider: true, billingCustomerId: true, billingCycle: true },
  });
  const e = entitlement(org ?? { plan: "trial", subscriptionStatus: "expired", trialEndsAt: null, currentPeriodEnd: null });
  const cfg = publicBillingConfig();
  const paidActive = e.state === "active" || e.state === "canceled" || e.state === "grace";
  const plans: PlanCard[] = PAID_PLAN_IDS.map((id) => {
    const p = PLANS[id];
    return {
      id, name: p.name, tagline: p.tagline, features: p.features, popular: p.popular,
      inr: { monthly: formatInr(p.inr.monthly), yearly: formatInr(p.inr.yearly) },
      usd: { monthly: formatUsd(p.usd.monthly), yearly: formatUsd(p.usd.yearly) },
      razorpay: cfg.razorpay.enabled ? cfg.razorpay.plans[id] : { monthly: false, yearly: false },
      stripe: cfg.stripe.enabled ? cfg.stripe.plans[id] : { monthly: false, yearly: false },
    };
  });
  const state = STATE[e.state] ?? STATE.expired;
  // Back from Stripe Checkout: the plan is activated only by Stripe's signed webhook, so wait for it.
  const waitingForStripe = sp.paid === "stripe" && !(org?.billingProvider === "stripe" && paidActive);

  return (
    <>
      {waitingForStripe && <AutoRefresh seconds={4} />}
      <PageTitle eyebrow="Admin" title="Billing" sub="Your MultiVoice subscription. Call minutes are billed separately by your own Vapi and Twilio accounts." />

      {sp.error && <p role="alert" className="mb-5 rounded-lg bg-failed/12 px-4 py-3 text-sm font-medium text-failed">{sp.error.slice(0, 300)}</p>}
      {sp.canceled && <p role="status" className="mb-5 rounded-lg bg-subtle px-4 py-3 text-sm text-ink-2">Checkout was closed. No payment was taken.</p>}
      {waitingForStripe && <p role="status" className="mb-5 rounded-lg bg-mint-50 px-4 py-3 text-sm font-medium text-primary-strong">Waiting for Stripe to confirm your payment… this page updates by itself.</p>}
      {sp.paid === "stripe" && !waitingForStripe && <p role="status" className="mb-5 rounded-lg bg-mint-50 px-4 py-3 text-sm font-medium text-primary-strong">Payment confirmed by Stripe — your plan is active.</p>}

      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader title="Your subscription" icon={CreditCard}><Badge tone={state.tone} dot>{state.label}</Badge></CardHeader>
          <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
            <div><dt className="text-muted">Plan</dt><dd className="mt-1 text-base font-semibold text-ink">{e.plan === "trial" ? "Free trial (all features)" : PLANS[e.plan as keyof typeof PLANS]?.name ?? e.plan}</dd></div>
            <div>
              <dt className="text-muted">{e.state === "trial" ? "Trial ends" : e.state === "canceled" ? "Access until" : e.state === "grace" ? "Grace ends in" : "Renews"}</dt>
              <dd className="mt-1 text-base font-semibold text-ink">
                {e.state === "trial" && org?.trialEndsAt ? `${formatDate(org.trialEndsAt, s.timezone)} · ${e.daysLeft} day${e.daysLeft === 1 ? "" : "s"} left`
                  : e.state === "grace" ? `${e.daysLeft} day${e.daysLeft === 1 ? "" : "s"}`
                  : org?.currentPeriodEnd && e.state !== "complimentary" ? formatDate(org.currentPeriodEnd, s.timezone) : "—"}
              </dd>
            </div>
            <div><dt className="text-muted">Paid with</dt><dd className="mt-1 text-base font-semibold text-ink">{org?.billingProvider === "razorpay" ? "Razorpay" : org?.billingProvider === "stripe" ? "Stripe" : "—"}{org?.billingCycle ? ` · ${org.billingCycle}` : ""}</dd></div>
          </dl>
          {e.message && <p className={`mt-4 rounded-lg px-4 py-3 text-sm ${e.active ? "bg-mint-50 text-primary-strong" : "bg-failed/12 text-failed"}`}>{e.message}</p>}
          {!e.active && <p className="mt-3 text-sm text-muted">Your data is safe. Agents, the dialer and integrations restart as soon as a plan is active.</p>}
          {paidActive && (
            <div className="mt-4 flex flex-wrap gap-2">
              {org?.billingProvider === "stripe" && org.billingCustomerId && (
                <form action={openStripePortal}><button className="btn btn-ghost btn-sm">Manage billing & invoices</button></form>
              )}
              {org?.billingProvider === "razorpay" && e.state === "active" && <CancelButton />}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="How billing works" icon={ShieldCheck} />
          <ul className="space-y-2.5 text-sm text-ink-2">
            <li className="flex gap-2"><CalendarClock size={16} className="mt-0.5 shrink-0 text-primary" /> Every new workspace gets 14 days free with all features.</li>
            <li className="flex gap-2"><CalendarClock size={16} className="mt-0.5 shrink-0 text-primary" /> Pay in INR with UPI, cards or netbanking (Razorpay), or by international card (Stripe).</li>
            <li className="flex gap-2"><CalendarClock size={16} className="mt-0.5 shrink-0 text-primary" /> Renews automatically; cancel any time and keep access until the period ends.</li>
            <li className="flex gap-2"><CalendarClock size={16} className="mt-0.5 shrink-0 text-primary" /> Card and UPI details are handled by the payment provider, never stored by MultiVoice.</li>
          </ul>
        </Card>
      </div>

      {e.state === "complimentary" ? (
        <Card><p className="text-sm text-muted">This is the platform owner&apos;s workspace: it is complimentary and never billed.</p></Card>
      ) : (
        <>
          {!cfg.razorpay.enabled && !cfg.stripe.enabled && (
            <p role="status" className="mb-4 rounded-lg border border-line bg-card px-4 py-3 text-sm text-ink-2">
              <b>Payments are not set up yet</b> — add the Razorpay and/or Stripe keys in the server <code>.env</code> (see docs/BILLING.md). The free trial works without them.
            </p>
          )}
          <PlanPicker plans={plans} currentPlan={e.plan} active={paidActive} anyProvider={cfg.razorpay.enabled || cfg.stripe.enabled} />
        </>
      )}
    </>
  );
}
