/**
 * Payment-provider signature checks (pure, constant-time comparisons; unit-tested).
 * - Razorpay checkout: HMAC-SHA256(key_secret, "<payment_id>|<subscription_id>").
 * - Razorpay webhook: HMAC-SHA256(webhook_secret, raw body) in X-Razorpay-Signature.
 * - Stripe webhook: Stripe-Signature "t=<unix>,v1=<hex>" where v1 = HMAC-SHA256(secret, "<t>.<raw body>").
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const hmacHex = (secret: string, data: string) => createHmac("sha256", secret).update(data, "utf8").digest("hex");

export function safeEqualHex(a: string, b: string) {
  if (!/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b) || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

export function verifyRazorpayPayment(paymentId: string, subscriptionId: string, signature: string, keySecret: string | null) {
  if (!keySecret || !paymentId || !subscriptionId || !signature) return false;
  return safeEqualHex(hmacHex(keySecret, `${paymentId}|${subscriptionId}`), signature);
}

export function verifyRazorpayWebhook(rawBody: string, signature: string | null, webhookSecret: string | null) {
  if (!webhookSecret || !signature) return false;
  return safeEqualHex(hmacHex(webhookSecret, rawBody), signature);
}

export type StripeCheck = { ok: true } | { ok: false; reason: "missing" | "malformed" | "expired" | "mismatch" };

export function verifyStripeSignature(rawBody: string, header: string | null, secret: string | null, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300): StripeCheck {
  if (!header || !secret) return { ok: false, reason: "missing" };
  let t: number | null = null;
  const v1: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.split("=", 2).map((x) => x?.trim());
    if (k === "t" && v && /^\d+$/.test(v)) t = Number(v);
    if (k === "v1" && v) v1.push(v);
  }
  if (t === null || !v1.length) return { ok: false, reason: "malformed" };
  if (Math.abs(nowSeconds - t) > toleranceSeconds) return { ok: false, reason: "expired" };
  const expected = hmacHex(secret, `${t}.${rawBody}`);
  return v1.some((s) => safeEqualHex(expected, s)) ? { ok: true } : { ok: false, reason: "mismatch" };
}
