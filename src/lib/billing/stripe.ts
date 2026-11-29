import "server-only";
import { siteUrl } from "../site";
import { BillingError } from "./apply";
import type { Cycle, PaidPlanId } from "./plans";
import { providerPlanId, stripeKeys } from "./provider-config";
import type { StripeSubscription } from "./status";

/** Stripe REST API (form-encoded) with plain fetch: Checkout, Billing portal, Subscriptions. */
const BASE = "https://api.stripe.com/v1";

interface Params {
  [key: string]: string | number | boolean | null | undefined | Params;
}

/** { a: { b: 1 } } → "a[b]=1" (Stripe's nested form encoding). */
export function stripeForm(params: Params, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") stripeForm(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

async function stripe<T>(method: "GET" | "POST", path: string, params?: Params): Promise<T> {
  const { secretKey } = stripeKeys();
  if (!secretKey) throw new BillingError("Stripe payments are not set up on this server.");
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { Authorization: `Bearer ${secretKey}`, ...(params ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
      body: params ? stripeForm(params).toString() : undefined,
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new BillingError("Could not reach Stripe. Please try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!res.ok) throw new BillingError(`Stripe: ${data.error?.message?.slice(0, 200) ?? `error ${res.status}`}`);
  return data;
}

export async function createStripeCheckout(input: { orgId: number; plan: PaidPlanId; cycle: Cycle; email: string; customerId: string | null }) {
  const price = providerPlanId("stripe", input.plan, input.cycle);
  if (!price) throw new BillingError("This plan is not available with Stripe yet.");
  const site = siteUrl();
  const meta = { organizationId: String(input.orgId), plan: input.plan, cycle: input.cycle };
  return stripe<{ id: string; url: string }>("POST", "/checkout/sessions", {
    mode: "subscription",
    line_items: { 0: { price, quantity: 1 } },
    client_reference_id: String(input.orgId),
    ...(input.customerId ? { customer: input.customerId } : { customer_email: input.email }),
    success_url: `${site}/app/billing?paid=stripe`,
    cancel_url: `${site}/app/billing?canceled=1`,
    allow_promotion_codes: true,
    metadata: meta,
    subscription_data: { metadata: meta },
  });
}

export const createStripePortal = (customerId: string) =>
  stripe<{ url: string }>("POST", "/billing_portal/sessions", { customer: customerId, return_url: `${siteUrl()}/app/billing` });

export const retrieveStripeSubscription = (id: string) => stripe<StripeSubscription & { id: string }>("GET", `/subscriptions/${encodeURIComponent(id)}`);
