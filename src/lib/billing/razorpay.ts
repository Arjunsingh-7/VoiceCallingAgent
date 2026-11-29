import "server-only";
import { BillingError } from "./apply";
import type { Cycle, PaidPlanId } from "./plans";
import { providerPlanId, razorpayKeys } from "./provider-config";
import type { RazorpaySubscription } from "./status";

/** Razorpay Subscriptions API (https://razorpay.com/docs/api/payments/subscriptions/) with plain fetch. */
const BASE = "https://api.razorpay.com/v1";

async function rzp<T>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
  const { keyId, keySecret } = razorpayKeys();
  if (!keyId || !keySecret) throw new BillingError("Razorpay payments are not set up on this server.");
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new BillingError("Could not reach Razorpay. Please try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: { description?: string } } & T;
  if (!res.ok) throw new BillingError(`Razorpay: ${data.error?.description?.slice(0, 200) ?? `error ${res.status}`}`);
  return data;
}

export async function createRazorpaySubscription(orgId: number, plan: PaidPlanId, cycle: Cycle) {
  const planId = providerPlanId("razorpay", plan, cycle);
  if (!planId) throw new BillingError("This plan is not available with Razorpay yet.");
  return rzp<RazorpaySubscription & { id: string; short_url?: string }>("POST", "/subscriptions", {
    plan_id: planId,
    // Renews until cancelled: about 10 years of billing cycles.
    total_count: cycle === "yearly" ? 10 : 120,
    customer_notify: 1,
    notes: { organizationId: String(orgId), plan, cycle },
  });
}

export const fetchRazorpaySubscription = (id: string) => rzp<RazorpaySubscription & { id: string }>("GET", `/subscriptions/${encodeURIComponent(id)}`);

/** Stops renewal; the workspace keeps its plan until the end of the paid period. */
export const cancelRazorpaySubscription = (id: string) =>
  rzp<RazorpaySubscription & { id: string }>("POST", `/subscriptions/${encodeURIComponent(id)}/cancel`, { cancel_at_cycle_end: 1 });
