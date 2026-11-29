import { describe, expect, it } from "vitest";
import { PLANS, entitlement, withinLimit } from "../src/lib/billing/plans";
import { planEnvKey, planFromProviderId, providerPlanId, publicBillingConfig } from "../src/lib/billing/provider-config";
import { razorpayEventUpdate, razorpayNote, razorpaySubscriptionUpdate, stripePeriodEnd, stripeStatusUpdate } from "../src/lib/billing/status";

const now = new Date("2026-12-01T10:00:00Z");
const day = 86_400_000;

describe("entitlement", () => {
  it("trial: all features while it runs, locked after", () => {
    const t = entitlement({ plan: "trial", subscriptionStatus: "trialing", trialEndsAt: new Date(now.getTime() + 5 * day), currentPeriodEnd: null }, now);
    expect(t).toMatchObject({ active: true, state: "trial", daysLeft: 5 });
    expect(t.limits).toEqual(PLANS.pro.limits);
    const x = entitlement({ plan: "trial", subscriptionStatus: "trialing", trialEndsAt: new Date(now.getTime() - day), currentPeriodEnd: null }, now);
    expect(x).toMatchObject({ active: false, state: "expired" });
    expect(x.limits.agents).toBe(0);
    expect(x.message).toMatch(/trial has ended/);
  });
  it("paid plan: active until the period end, with that plan's limits", () => {
    const a = entitlement({ plan: "starter", subscriptionStatus: "active", trialEndsAt: null, currentPeriodEnd: new Date(now.getTime() + 10 * day) }, now);
    expect(a).toMatchObject({ active: true, state: "active", plan: "starter" });
    expect(a.limits).toMatchObject({ agents: 2, users: 1, integrations: false });
    expect(entitlement({ plan: "starter", subscriptionStatus: "active", trialEndsAt: null, currentPeriodEnd: new Date(now.getTime() - day) }, now).active).toBe(false);
  });
  it("cancelled: keeps access until the paid period ends", () => {
    const c = entitlement({ plan: "growth", subscriptionStatus: "canceled", trialEndsAt: null, currentPeriodEnd: new Date(now.getTime() + 3 * day) }, now);
    expect(c).toMatchObject({ active: true, state: "canceled", daysLeft: 3 });
    expect(entitlement({ plan: "growth", subscriptionStatus: "canceled", trialEndsAt: null, currentPeriodEnd: new Date(now.getTime() - day) }, now).active).toBe(false);
  });
  it("past due: 3 days of grace after the period end, then locked", () => {
    const end = new Date(now.getTime() - day);
    expect(entitlement({ plan: "pro", subscriptionStatus: "past_due", trialEndsAt: null, currentPeriodEnd: end }, now)).toMatchObject({ active: true, state: "grace", daysLeft: 2 });
    expect(entitlement({ plan: "pro", subscriptionStatus: "past_due", trialEndsAt: null, currentPeriodEnd: new Date(now.getTime() - 4 * day) }, now).active).toBe(false);
  });
  it("the platform owner's workspace is complimentary", () => {
    expect(entitlement({ plan: "trial", subscriptionStatus: "expired", trialEndsAt: null, currentPeriodEnd: null, usePlatformKeys: true }, now)).toMatchObject({ active: true, state: "complimentary", plan: "pro" });
  });
  it("limits: null means unlimited", () => {
    expect(withinLimit(null, 999)).toBe(true);
    expect(withinLimit(2, 1)).toBe(true);
    expect(withinLimit(2, 2)).toBe(false);
  });
});

describe("provider plan ids", () => {
  const env = {
    RAZORPAY_KEY_ID: "rzp_test_x", RAZORPAY_KEY_SECRET: "s",
    RAZORPAY_PLAN_GROWTH_MONTHLY: "plan_G1", RAZORPAY_PLAN_PRO_YEARLY: "plan_PY",
    STRIPE_SECRET_KEY: "sk_test", STRIPE_PRICE_STARTER_MONTHLY: "price_S1",
  };
  it("maps our plans to env ids and back; unknown ids never grant a plan", () => {
    expect(planEnvKey("razorpay", "growth", "monthly")).toBe("RAZORPAY_PLAN_GROWTH_MONTHLY");
    expect(planEnvKey("stripe", "pro", "yearly")).toBe("STRIPE_PRICE_PRO_YEARLY");
    expect(providerPlanId("razorpay", "growth", "monthly", env)).toBe("plan_G1");
    expect(planFromProviderId("razorpay", "plan_PY", env)).toEqual({ plan: "pro", cycle: "yearly" });
    expect(planFromProviderId("stripe", "price_S1", env)).toEqual({ plan: "starter", cycle: "monthly" });
    expect(planFromProviderId("stripe", "price_unknown", env)).toBeNull();
    expect(planFromProviderId("razorpay", undefined, env)).toBeNull();
  });
  it("public config: only booleans and the public key id", () => {
    const c = publicBillingConfig(env);
    expect(c.razorpay).toMatchObject({ enabled: true, keyId: "rzp_test_x" });
    expect(c.razorpay.plans.growth).toEqual({ monthly: true, yearly: false });
    expect(c.stripe.enabled).toBe(true);
    expect(JSON.stringify(c)).not.toContain("sk_test");
    expect(publicBillingConfig({}).razorpay.enabled).toBe(false);
  });
});

describe("status mapping", () => {
  const end = Math.floor(new Date("2027-01-01T00:00:00Z").getTime() / 1000);
  it("Razorpay webhook events", () => {
    expect(razorpayEventUpdate("subscription.charged", { current_end: end })).toEqual({ status: "active", periodEnd: new Date(end * 1000) });
    expect(razorpayEventUpdate("subscription.halted", { current_end: end })?.status).toBe("past_due");
    expect(razorpayEventUpdate("subscription.cancelled", { current_end: end })?.status).toBe("canceled");
    expect(razorpayEventUpdate("subscription.completed", { ended_at: end })?.status).toBe("expired");
    expect(razorpayEventUpdate("order.paid", null)).toBeNull();
  });
  it("Razorpay subscription fetched after checkout, and its notes", () => {
    expect(razorpaySubscriptionUpdate({ status: "authenticated", current_end: end })?.status).toBe("active");
    expect(razorpaySubscriptionUpdate({ status: "created" })).toBeNull();
    expect(razorpayNote({ notes: { organizationId: "7" } }, "organizationId")).toBe("7");
    expect(razorpayNote({ notes: [] }, "organizationId")).toBeNull();
  });
  it("Stripe subscription states", () => {
    expect(stripeStatusUpdate({ status: "active", current_period_end: end })).toEqual({ status: "active", periodEnd: new Date(end * 1000) });
    expect(stripeStatusUpdate({ status: "active", cancel_at_period_end: true, current_period_end: end }).status).toBe("canceled");
    expect(stripeStatusUpdate({ status: "past_due" }).status).toBe("past_due");
    expect(stripeStatusUpdate({ status: "canceled", ended_at: end }).status).toBe("expired");
    // Newer API versions put the period end on the item.
    expect(stripePeriodEnd({ items: { data: [{ current_period_end: end }] } })).toEqual(new Date(end * 1000));
  });
});
