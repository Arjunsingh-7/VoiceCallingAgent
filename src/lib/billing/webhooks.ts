import "server-only";
import { applySubscription, orgById, orgBySubscription, type BillingOrg } from "./apply";
import { planFromProviderId } from "./provider-config";
import { creditFromPayment } from "./razorpay-orders";
import { retrieveStripeSubscription } from "./stripe";
import {
  razorpayEventUpdate, razorpayNote, stripeCustomerId, stripePriceId, stripeStatusUpdate,
  type RazorpaySubscription, type StripeSubscription,
} from "./status";

/**
 * Signed webhook events → subscription state. The signature is checked by the route before these run;
 * the plan always comes from the provider's own plan / price id (mapped through the server environment).
 * Returns a short result for logs ("ignored: …" when the event does not apply).
 */

const isActivation = (s: string) => s === "active";

/** An event from an older subscription must not overwrite the workspace's current one. */
function belongsToCurrent(org: BillingOrg, subscriptionId: string, status: string) {
  return !org.billingSubscriptionId || org.billingSubscriptionId === subscriptionId || isActivation(status);
}

// ------------------------------------------------------------------ Razorpay

type RazorpayWebhook = {
  event?: string;
  payload?: {
    subscription?: { entity?: RazorpaySubscription };
    payment?: { entity?: { id?: string; subscription_id?: string; invoice_id?: string; order_id?: string; notes?: Record<string, string> | unknown[] } };
    order?: { entity?: { id?: string } };
  };
};

/** Wallet recharges (one-time order payments) — subscription payments carry a subscription / invoice id. */
const WALLET_EVENTS = new Set(["order.paid", "payment.captured"]);

export async function handleRazorpayEvent(body: RazorpayWebhook): Promise<{ orgId: number | null; result: string }> {
  const event = String(body.event ?? "");
  const pay = body.payload?.payment?.entity;
  if (WALLET_EVENTS.has(event) && pay?.id && !pay.subscription_id && !pay.invoice_id) {
    // Everything is re-read from Razorpay (payment status, order notes): the event only says which payment.
    const out = await creditFromPayment(pay.id, pay.order_id ?? body.payload?.order?.entity?.id ?? null);
    if (out.status === "credited" || out.status === "duplicate") return { orgId: out.orgId, result: `${event} → wallet ${out.status} ${out.creditPaise} paise` };
    if (out.status === "pending") return { orgId: null, result: `${event} → payment not captured yet` };
    return { orgId: null, result: `ignored: ${"reason" in out ? out.reason : out.status}` };
  }
  const sub = body.payload?.subscription?.entity ?? null;
  const payment = body.payload?.payment?.entity ?? null;
  const subId = sub?.id ?? payment?.subscription_id ?? null;
  const update = razorpayEventUpdate(event, sub);
  if (!update || !subId) return { orgId: null, result: `ignored: ${event || "unknown event"}` };

  const org = (await orgBySubscription(subId)) ?? (await orgById(Number(razorpayNote(sub, "organizationId") ?? razorpayNote(payment as RazorpaySubscription, "organizationId"))));
  if (!org) return { orgId: null, result: "ignored: no workspace for this subscription" };
  if (!belongsToCurrent(org, subId, update.status)) return { orgId: org.id, result: "ignored: older subscription" };

  const mapped = planFromProviderId("razorpay", sub?.plan_id);
  if (update.status === "active" && !mapped) return { orgId: org.id, result: "ignored: unknown Razorpay plan id (check RAZORPAY_PLAN_* env)" };
  await applySubscription(org.id, { provider: "razorpay", plan: mapped?.plan ?? null, cycle: mapped?.cycle ?? null, update, subscriptionId: subId, customerId: sub?.customer_id ?? null }, `razorpay:${event}`);
  return { orgId: org.id, result: `${event} → ${update.status}` };
}

// ------------------------------------------------------------------ Stripe

type StripeEvent = { id?: string; type?: string; data?: { object?: Record<string, unknown> } };

async function applyStripeSubscription(org: BillingOrg, sub: StripeSubscription & { id: string }, source: string) {
  const update = stripeStatusUpdate(sub);
  if (!belongsToCurrent(org, sub.id, update.status)) return "ignored: older subscription";
  const mapped = planFromProviderId("stripe", stripePriceId(sub));
  if (update.status === "active" && !mapped) return "ignored: unknown Stripe price id (check STRIPE_PRICE_* env)";
  await applySubscription(org.id, { provider: "stripe", plan: mapped?.plan ?? null, cycle: mapped?.cycle ?? null, update, subscriptionId: sub.id, customerId: stripeCustomerId(sub.customer) }, source);
  return `${source} → ${update.status}`;
}

const invoiceSubscriptionId = (inv: Record<string, unknown>) => {
  const direct = inv.subscription;
  if (typeof direct === "string") return direct;
  const parent = inv.parent as { subscription_details?: { subscription?: string } } | undefined;
  return parent?.subscription_details?.subscription ?? null;
};

export async function handleStripeEvent(event: StripeEvent): Promise<{ orgId: number | null; result: string }> {
  const type = String(event.type ?? "");
  const obj = event.data?.object ?? {};

  if (type === "checkout.session.completed") {
    if (obj.mode !== "subscription" || typeof obj.subscription !== "string") return { orgId: null, result: "ignored: not a subscription checkout" };
    const meta = (obj.metadata ?? {}) as Record<string, string>;
    const org = (await orgBySubscription(obj.subscription)) ?? (await orgById(Number(obj.client_reference_id ?? meta.organizationId)));
    if (!org) return { orgId: null, result: "ignored: no workspace for this checkout" };
    const sub = await retrieveStripeSubscription(obj.subscription);
    return { orgId: org.id, result: await applyStripeSubscription(org, sub, "stripe:checkout.session.completed") };
  }

  if (type === "customer.subscription.created" || type === "customer.subscription.updated" || type === "customer.subscription.deleted") {
    const sub = obj as StripeSubscription & { id: string };
    const org = (await orgBySubscription(sub.id)) ?? (await orgById(Number(sub.metadata?.organizationId)));
    if (!org) return { orgId: null, result: "ignored: no workspace for this subscription" };
    return { orgId: org.id, result: await applyStripeSubscription(org, sub, `stripe:${type}`) };
  }

  if (type === "invoice.paid" || type === "invoice.payment_succeeded" || type === "invoice.payment_failed") {
    const subId = invoiceSubscriptionId(obj);
    const org = await orgBySubscription(subId);
    if (!org || !subId) return { orgId: null, result: "ignored: invoice for an unknown subscription" };
    if (type === "invoice.payment_failed") {
      await applySubscription(org.id, { provider: "stripe", plan: null, cycle: null, update: { status: "past_due", periodEnd: null }, subscriptionId: subId }, "stripe:invoice.payment_failed");
      return { orgId: org.id, result: "invoice.payment_failed → past_due" };
    }
    const sub = await retrieveStripeSubscription(subId);
    return { orgId: org.id, result: await applyStripeSubscription(org, sub, `stripe:${type}`) };
  }

  return { orgId: null, result: `ignored: ${type || "unknown event"}` };
}
