import "server-only";
import { creditWallet } from "../wallet";
import { BillingError } from "./apply";
import { razorpayKeys } from "./provider-config";
import { hmacHex, safeEqualHex } from "./signatures";

/**
 * Wallet recharges with Razorpay Orders (one-time payments: UPI, cards, netbanking, wallets).
 *
 *  1. startRecharge (server) creates an order for the amount to pay; the wallet credit and the workspace id
 *     are written into the order's notes by the server, so the browser cannot change them.
 *  2. The browser opens Razorpay Checkout with the order id and gets back payment id + signature.
 *  3. confirmRecharge (server) checks the signature, then asks Razorpay for the order and the payment and
 *     credits the wallet with creditFromPayment. The webhook (order.paid / payment.captured) runs the same
 *     function, so a closed browser tab still credits the money — exactly once (reference razorpay:<payment>).
 */

const BASE = "https://api.razorpay.com/v1";

/** Largest single recharge (₹10,00,000): above this, contact the platform owner. */
export const MAX_RECHARGE_PAISE = 100_000_000;
export const RECHARGE_PURPOSE = "wallet_recharge";

// ------------------------------------------------------------------ pure (unit-tested)

/** A recharge must be whole rupees, at least the platform minimum and at most MAX_RECHARGE_PAISE. */
export function validateRecharge(creditPaise: number | null | undefined, minPaise: number): { ok: true; creditPaise: number } | { ok: false; error: string } {
  if (creditPaise === null || creditPaise === undefined || !Number.isSafeInteger(creditPaise) || creditPaise <= 0) return { ok: false, error: "Enter an amount in rupees." };
  if (creditPaise % 100 !== 0) return { ok: false, error: "Enter a whole number of rupees." };
  if (creditPaise < minPaise) return { ok: false, error: `The smallest recharge is ₹${(minPaise / 100).toLocaleString("en-IN")}.` };
  if (creditPaise > MAX_RECHARGE_PAISE) return { ok: false, error: `The largest recharge is ₹${(MAX_RECHARGE_PAISE / 100).toLocaleString("en-IN")}. Please contact support for more.` };
  return { ok: true, creditPaise };
}

/** Razorpay Checkout for an order: signature = HMAC-SHA256(key_secret, "<order_id>|<payment_id>"). */
export function verifyOrderSignature(orderId: string, paymentId: string, signature: string, keySecret: string | null): boolean {
  if (!keySecret || !orderId || !paymentId || !signature) return false;
  return safeEqualHex(hmacHex(keySecret, `${orderId}|${paymentId}`), signature);
}

export type RazorpayOrder = {
  id: string;
  amount: number;
  amount_paid?: number;
  currency?: string;
  status?: string; // created | attempted | paid
  notes?: Record<string, string> | unknown[];
};

export type RazorpayPayment = {
  id: string;
  order_id?: string | null;
  amount?: number;
  status?: string; // created | authorized | captured | refunded | failed
  subscription_id?: string | null;
  invoice_id?: string | null;
};

/** The wallet credit an order was created for (from the server-written notes); null for other orders. */
export function orderCredit(order: Pick<RazorpayOrder, "amount" | "notes">): { orgId: number; creditPaise: number } | null {
  const notes = order.notes && !Array.isArray(order.notes) ? order.notes : null;
  if (!notes || notes.purpose !== RECHARGE_PURPOSE) return null;
  const orgId = Number(notes.orgId);
  const creditPaise = Number(notes.creditPaise);
  if (!Number.isSafeInteger(orgId) || orgId <= 0 || !Number.isSafeInteger(creditPaise) || creditPaise <= 0) return null;
  // The amount paid includes any GST, so it is never less than the credit.
  if (!Number.isSafeInteger(order.amount) || order.amount < creditPaise) return null;
  return { orgId, creditPaise };
}

// ------------------------------------------------------------------ Razorpay API

export const razorpayReady = () => {
  const k = razorpayKeys();
  return Boolean(k.keyId && k.keySecret);
};

async function rzp<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const { keyId, keySecret } = razorpayKeys();
  if (!keyId || !keySecret) throw new BillingError("Online payment is being set up. Please contact support.");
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
    throw new BillingError("Could not reach the payment service. Please try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: { description?: string } } & T;
  if (!res.ok) throw new BillingError(`Payment service: ${data.error?.description?.slice(0, 200) ?? `error ${res.status}`}`);
  return data;
}

export function createRechargeOrder(input: { orgId: number; creditPaise: number; payPaise: number }) {
  return rzp<RazorpayOrder>("POST", "/orders", {
    amount: input.payPaise,
    currency: "INR",
    // Capture automatically: the money is final as soon as the customer pays, and the wallet is credited.
    payment_capture: 1,
    receipt: `w${input.orgId}-${Date.now()}`.slice(0, 40),
    notes: { purpose: RECHARGE_PURPOSE, orgId: String(input.orgId), creditPaise: String(input.creditPaise) },
  });
}

const fetchOrder = (id: string) => rzp<RazorpayOrder>("GET", `/orders/${encodeURIComponent(id)}`);
const fetchPayment = (id: string) => rzp<RazorpayPayment>("GET", `/payments/${encodeURIComponent(id)}`);

export type CreditOutcome =
  | { status: "credited" | "duplicate"; orgId: number; creditPaise: number; balancePaise: number }
  | { status: "pending" }
  | { status: "ignored"; reason: string };

/**
 * Credit the wallet for a Razorpay payment, using only what Razorpay itself reports: the payment must be
 * captured and belong to a recharge order created by this server. Idempotent per payment id.
 */
export async function creditFromPayment(paymentId: string, orderIdHint?: string | null): Promise<CreditOutcome> {
  if (!/^pay_[A-Za-z0-9]+$/.test(paymentId)) return { status: "ignored", reason: "not a payment id" };
  const payment = await fetchPayment(paymentId);
  if (payment.subscription_id || payment.invoice_id) return { status: "ignored", reason: "subscription payment" };
  const orderId = payment.order_id ?? orderIdHint ?? null;
  if (!orderId || (orderIdHint && payment.order_id && orderIdHint !== payment.order_id)) return { status: "ignored", reason: "payment does not match the order" };
  if (payment.status !== "captured") return payment.status === "authorized" || payment.status === "created" ? { status: "pending" } : { status: "ignored", reason: `payment ${payment.status ?? "unknown"}` };
  const order = await fetchOrder(orderId);
  const credit = orderCredit(order);
  if (!credit) return { status: "ignored", reason: "not a wallet recharge order" };
  if (typeof payment.amount === "number" && payment.amount < credit.creditPaise) return { status: "ignored", reason: "paid less than the credit" };
  const r = await creditWallet(credit.orgId, { kind: "recharge", amountPaise: credit.creditPaise, reference: `razorpay:${payment.id}`, note: `Recharge · Razorpay ${payment.id}` });
  return { status: r.duplicate ? "duplicate" : "credited", orgId: credit.orgId, creditPaise: credit.creditPaise, balancePaise: r.balancePaise };
}
