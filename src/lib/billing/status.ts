/**
 * Provider subscription states → our subscription status (pure; unit-tested).
 * Our statuses: active | past_due | canceled (paid until the period end, not renewing) | expired.
 */

export type SubscriptionUpdate = { status: "active" | "past_due" | "canceled" | "expired"; periodEnd: Date | null };

const fromUnix = (s: unknown) => (typeof s === "number" && s > 0 ? new Date(s * 1000) : null);

// ------------------------------------------------------------------ Razorpay

export type RazorpaySubscription = {
  id?: string;
  plan_id?: string;
  status?: string;
  current_start?: number | null;
  current_end?: number | null;
  ended_at?: number | null;
  customer_id?: string | null;
  notes?: Record<string, string> | unknown[] | null;
};

/** Razorpay webhook event (subscription.*, payment.failed) → our status. null = event does not change it. */
export function razorpayEventUpdate(event: string, sub: RazorpaySubscription | null): SubscriptionUpdate | null {
  const end = fromUnix(sub?.current_end ?? null);
  switch (event) {
    case "subscription.activated":
    case "subscription.charged":
    case "subscription.resumed":
      return { status: "active", periodEnd: end };
    case "subscription.pending":
    case "subscription.halted":
    case "subscription.paused":
    case "payment.failed":
      return { status: "past_due", periodEnd: end };
    case "subscription.cancelled":
      return { status: "canceled", periodEnd: end ?? fromUnix(sub?.ended_at ?? null) };
    case "subscription.completed":
      return { status: "expired", periodEnd: end ?? fromUnix(sub?.ended_at ?? null) };
    default:
      return null;
  }
}

/** A subscription fetched from Razorpay right after checkout. */
export function razorpaySubscriptionUpdate(sub: RazorpaySubscription): SubscriptionUpdate | null {
  switch (sub.status) {
    case "active":
    case "authenticated":
      return { status: "active", periodEnd: fromUnix(sub.current_end ?? null) };
    case "pending":
    case "halted":
      return { status: "past_due", periodEnd: fromUnix(sub.current_end ?? null) };
    case "cancelled":
      return { status: "canceled", periodEnd: fromUnix(sub.current_end ?? null) };
    case "completed":
    case "expired":
      return { status: "expired", periodEnd: fromUnix(sub.ended_at ?? sub.current_end ?? null) };
    default:
      return null;
  }
}

/** Razorpay notes come as an object (or [] when empty). */
export function razorpayNote(sub: RazorpaySubscription | null | undefined, key: string): string | null {
  const n = sub?.notes;
  if (!n || Array.isArray(n) || typeof n !== "object") return null;
  const v = (n as Record<string, unknown>)[key];
  return typeof v === "string" || typeof v === "number" ? String(v) : null;
}

// ------------------------------------------------------------------ Stripe

export type StripeSubscription = {
  id?: string;
  status?: string;
  customer?: string | { id?: string } | null;
  cancel_at_period_end?: boolean;
  current_period_end?: number | null;
  ended_at?: number | null;
  metadata?: Record<string, string> | null;
  items?: { data?: { price?: { id?: string }; current_period_end?: number | null }[] };
};

export const stripePriceId = (sub: StripeSubscription) => sub.items?.data?.[0]?.price?.id ?? null;
/** Newer Stripe API versions keep the period end on the subscription item. */
export const stripePeriodEnd = (sub: StripeSubscription) => fromUnix(sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? null);
export const stripeCustomerId = (c: StripeSubscription["customer"]) => (typeof c === "string" ? c : c?.id ?? null);

export function stripeStatusUpdate(sub: StripeSubscription): SubscriptionUpdate {
  const end = stripePeriodEnd(sub);
  switch (sub.status) {
    case "active":
    case "trialing":
      return { status: sub.cancel_at_period_end ? "canceled" : "active", periodEnd: end };
    case "past_due":
    case "unpaid":
    case "incomplete":
    case "paused":
      return { status: "past_due", periodEnd: end };
    default:
      // canceled, incomplete_expired
      return { status: "expired", periodEnd: fromUnix(sub.ended_at ?? null) ?? end };
  }
}
