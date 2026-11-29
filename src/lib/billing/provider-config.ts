/**
 * Which payment providers are set up, and the mapping between our plans and the providers' plan / price
 * ids (from the server environment). Pure: takes the environment as a parameter so it is unit-tested.
 * Only booleans and the public Razorpay key id ever leave the server.
 */
import { PAID_PLAN_IDS, type Cycle, type PaidPlanId } from "./plans";

export type ProviderId = "razorpay" | "stripe";
export const CYCLES: Cycle[] = ["monthly", "yearly"];

type Env = Record<string, string | undefined>;
const val = (env: Env, k: string) => env[k]?.trim() || null;

/** RAZORPAY_PLAN_GROWTH_MONTHLY, STRIPE_PRICE_PRO_YEARLY … */
export const planEnvKey = (provider: ProviderId, plan: PaidPlanId, cycle: Cycle) =>
  `${provider === "razorpay" ? "RAZORPAY_PLAN" : "STRIPE_PRICE"}_${plan.toUpperCase()}_${cycle.toUpperCase()}`;

export function providerPlanId(provider: ProviderId, plan: PaidPlanId, cycle: Cycle, env: Env = process.env): string | null {
  return val(env, planEnvKey(provider, plan, cycle));
}

/** The provider's plan / price id → our plan. Unknown ids never grant a plan. */
export function planFromProviderId(provider: ProviderId, id: string | null | undefined, env: Env = process.env): { plan: PaidPlanId; cycle: Cycle } | null {
  if (!id) return null;
  for (const plan of PAID_PLAN_IDS) for (const cycle of CYCLES) if (providerPlanId(provider, plan, cycle, env) === id) return { plan, cycle };
  return null;
}

export const razorpayKeys = (env: Env = process.env) => ({
  keyId: val(env, "RAZORPAY_KEY_ID"),
  keySecret: val(env, "RAZORPAY_KEY_SECRET"),
  webhookSecret: val(env, "RAZORPAY_WEBHOOK_SECRET"),
});

export const stripeKeys = (env: Env = process.env) => ({
  secretKey: val(env, "STRIPE_SECRET_KEY"),
  webhookSecret: val(env, "STRIPE_WEBHOOK_SECRET"),
});

export type PublicBillingConfig = {
  razorpay: { enabled: boolean; keyId: string | null; plans: Record<PaidPlanId, Record<Cycle, boolean>> };
  stripe: { enabled: boolean; plans: Record<PaidPlanId, Record<Cycle, boolean>> };
};

function planTable(provider: ProviderId, env: Env) {
  return Object.fromEntries(PAID_PLAN_IDS.map((p) => [p, { monthly: Boolean(providerPlanId(provider, p, "monthly", env)), yearly: Boolean(providerPlanId(provider, p, "yearly", env)) }])) as Record<PaidPlanId, Record<Cycle, boolean>>;
}

/** What the billing page may know: which providers / plans can be bought. No secrets. */
export function publicBillingConfig(env: Env = process.env): PublicBillingConfig {
  const rz = razorpayKeys(env);
  const st = stripeKeys(env);
  const rzPlans = planTable("razorpay", env);
  const stPlans = planTable("stripe", env);
  const any = (t: Record<PaidPlanId, Record<Cycle, boolean>>) => PAID_PLAN_IDS.some((p) => t[p].monthly || t[p].yearly);
  return {
    razorpay: { enabled: Boolean(rz.keyId && rz.keySecret && any(rzPlans)), keyId: rz.keyId, plans: rzPlans },
    stripe: { enabled: Boolean(st.secretKey && any(stPlans)), plans: stPlans },
  };
}
