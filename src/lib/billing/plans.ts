/**
 * Plans and what they allow. Pure data + pure functions (unit-tested). Prices are shown in the app; the
 * amount actually charged is the plan configured at the payment provider (Razorpay plan / Stripe price),
 * whose ids are in the server environment — change both together.
 */

export type PlanId = "trial" | "starter" | "growth" | "pro";
export type PaidPlanId = Exclude<PlanId, "trial">;
export type Cycle = "monthly" | "yearly";

export type Limits = {
  agents: number | null; // null = unlimited
  users: number | null;
  /** Google Sheets, n8n / webhooks, API tokens */
  integrations: boolean;
  /** Questionnaires, extraction, lead scoring */
  intelligence: boolean;
};

export type Plan = {
  id: PaidPlanId;
  name: string;
  tagline: string;
  inr: { monthly: number; yearly: number };
  usd: { monthly: number; yearly: number };
  limits: Limits;
  features: string[];
  popular?: boolean;
};

export const TRIAL_DAYS = 14;
/** Paid but the last payment failed: days of grace before the workspace locks. */
export const GRACE_DAYS = 3;

export const PLANS: Record<PaidPlanId, Plan> = {
  starter: {
    id: "starter",
    name: "Starter",
    tagline: "One business line, answered 24/7",
    inr: { monthly: 1999, yearly: 19990 },
    usd: { monthly: 25, yearly: 250 },
    limits: { agents: 2, users: 1, integrations: false, intelligence: true },
    features: ["2 AI agents", "1 team member", "Knowledge base & CRM", "Conversation Intelligence", "Excel & CSV exports"],
  },
  growth: {
    id: "growth",
    name: "Growth",
    tagline: "For teams that run campaigns",
    inr: { monthly: 4999, yearly: 49990 },
    usd: { monthly: 59, yearly: 590 },
    limits: { agents: 10, users: 5, integrations: true, intelligence: true },
    features: ["10 AI agents", "5 team members", "Everything in Starter", "Google Sheets sync", "n8n / webhooks & REST API"],
    popular: true,
  },
  pro: {
    id: "pro",
    name: "Pro",
    tagline: "Unlimited agents and seats",
    inr: { monthly: 9999, yearly: 99990 },
    usd: { monthly: 119, yearly: 1190 },
    limits: { agents: null, users: null, integrations: true, intelligence: true },
    features: ["Unlimited AI agents", "Unlimited team members", "Everything in Growth", "Priority support"],
  },
};

export const PAID_PLAN_IDS = ["starter", "growth", "pro"] as const;

/** The trial includes everything (like Pro) so a new workspace can test every feature. */
export const TRIAL_LIMITS: Limits = PLANS.pro.limits;

export type BillingState = {
  plan: string;
  subscriptionStatus: string;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  usePlatformKeys?: boolean;
  /** Prepaid wallet (paise). When given, the workspace is on the wallet model: it may call while it has money. */
  walletPaise?: number;
  creditLimitPaise?: number;
  /** Below this the owner is reminded to recharge (paise). */
  lowBalancePaise?: number;
  /** Price of one billing step (paise): the least money a call needs. */
  minCallPaise?: number;
};

export type Entitlement = {
  /** May use the product: trial running, paid and current, grace period, or the platform owner's workspace. */
  active: boolean;
  /** May place / take calls now (wallet model: the balance covers a billing step). Defaults to `active`. */
  canCall?: boolean;
  plan: PlanId;
  limits: Limits;
  state: "trial" | "active" | "grace" | "expired" | "canceled" | "complimentary" | "wallet" | "empty";
  daysLeft: number | null;
  message: string | null;
};

const LOCKED: Limits = { agents: 0, users: 0, integrations: false, intelligence: false };

export function entitlement(b: BillingState, now = new Date()): Entitlement {
  const days = (d: Date | null) => (d ? Math.max(0, Math.ceil((d.getTime() - now.getTime()) / 86_400_000)) : null);
  if (b.usePlatformKeys) return { active: true, plan: "pro", limits: PLANS.pro.limits, state: "complimentary", daysLeft: null, message: null };
  if (b.walletPaise !== undefined) {
    // Wallet model: every feature is included; calls are paid per minute from the balance.
    const spendable = b.walletPaise + Math.max(0, b.creditLimitPaise ?? 0);
    const rupees = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
    if (spendable < Math.max(1, b.minCallPaise ?? 1)) {
      // The workspace keeps every feature (data, exports, settings); only calls stop until it recharges.
      return { active: true, canCall: false, plan: "pro", limits: PLANS.pro.limits, state: "empty", daysLeft: null, message: `Your wallet balance is ${rupees(b.walletPaise)}. Recharge your wallet to start calling again.` };
    }
    const low = b.lowBalancePaise !== undefined && b.walletPaise < b.lowBalancePaise;
    return { active: true, canCall: true, plan: "pro", limits: PLANS.pro.limits, state: "wallet", daysLeft: null, message: low ? `Low wallet balance: ${rupees(b.walletPaise)}. Recharge to keep your agents calling.` : null };
  }
  const paid = (PLANS as Record<string, Plan | undefined>)[b.plan];
  if (paid && (b.subscriptionStatus === "active" || b.subscriptionStatus === "canceled") && (!b.currentPeriodEnd || b.currentPeriodEnd > now)) {
    const ending = b.subscriptionStatus === "canceled";
    return {
      active: true, plan: paid.id, limits: paid.limits, state: ending ? "canceled" : "active", daysLeft: days(b.currentPeriodEnd),
      message: ending ? `Your ${paid.name} plan ends in ${days(b.currentPeriodEnd)} day(s). Renew to keep your agents running.` : null,
    };
  }
  if (paid && b.subscriptionStatus === "past_due") {
    const graceEnd = new Date((b.currentPeriodEnd ?? now).getTime() + GRACE_DAYS * 86_400_000);
    if (graceEnd > now) return { active: true, plan: paid.id, limits: paid.limits, state: "grace", daysLeft: days(graceEnd), message: "Your last payment failed. Update your payment method to avoid interruption." };
  }
  if (b.plan === "trial" && b.trialEndsAt && b.trialEndsAt > now) {
    const left = days(b.trialEndsAt)!;
    return { active: true, plan: "trial", limits: TRIAL_LIMITS, state: "trial", daysLeft: left, message: `Free trial: ${left} day${left === 1 ? "" : "s"} left. Choose a plan to keep your agents running.` };
  }
  return {
    active: false, plan: (paid?.id ?? "trial") as PlanId, limits: LOCKED, state: "expired", daysLeft: 0,
    message: b.plan === "trial" ? "Your 14-day free trial has ended. Choose a plan to continue." : "Your subscription has ended. Choose a plan to continue.",
  };
}

/** Within a limit? (null = unlimited) */
export const withinLimit = (limit: number | null, current: number) => limit === null || current < limit;

export const formatInr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
export const formatUsd = (n: number) => `$${n.toLocaleString("en-US")}`;
