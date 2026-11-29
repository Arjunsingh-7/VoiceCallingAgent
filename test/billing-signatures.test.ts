import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyRazorpayPayment, verifyRazorpayWebhook, verifyStripeSignature } from "../src/lib/billing/signatures";
import { stripeForm } from "../src/lib/billing/stripe";

const hmac = (k: string, d: string) => createHmac("sha256", k).update(d).digest("hex");

describe("Razorpay signatures", () => {
  it("checkout: HMAC(key_secret, payment_id|subscription_id)", () => {
    const sig = hmac("key_secret", "pay_1|sub_1");
    expect(verifyRazorpayPayment("pay_1", "sub_1", sig, "key_secret")).toBe(true);
    expect(verifyRazorpayPayment("pay_1", "sub_2", sig, "key_secret")).toBe(false);
    expect(verifyRazorpayPayment("pay_1", "sub_1", sig, "other")).toBe(false);
    expect(verifyRazorpayPayment("pay_1", "sub_1", sig, null)).toBe(false);
    expect(verifyRazorpayPayment("pay_1", "sub_1", "not-hex", "key_secret")).toBe(false);
  });
  it("webhook: HMAC(webhook_secret, raw body)", () => {
    const body = JSON.stringify({ event: "subscription.charged" });
    expect(verifyRazorpayWebhook(body, hmac("whsec", body), "whsec")).toBe(true);
    expect(verifyRazorpayWebhook(body + " ", hmac("whsec", body), "whsec")).toBe(false);
    expect(verifyRazorpayWebhook(body, null, "whsec")).toBe(false);
    expect(verifyRazorpayWebhook(body, hmac("whsec", body), null)).toBe(false);
  });
});

describe("Stripe signature", () => {
  const body = '{"id":"evt_1","type":"invoice.paid"}';
  const t = 1_800_000_000;
  const header = (secret: string, ts = t, payload = body) => `t=${ts},v1=${hmac(secret, `${ts}.${payload}`)}`;
  it("accepts a valid signature (also among several v1 values)", () => {
    expect(verifyStripeSignature(body, header("whsec_x"), "whsec_x", t)).toEqual({ ok: true });
    expect(verifyStripeSignature(body, `t=${t},v1=${"0".repeat(64)},v1=${hmac("whsec_x", `${t}.${body}`)}`, "whsec_x", t + 10)).toEqual({ ok: true });
  });
  it("rejects wrong secret, changed body, old timestamp and malformed headers", () => {
    expect(verifyStripeSignature(body, header("other"), "whsec_x", t)).toEqual({ ok: false, reason: "mismatch" });
    expect(verifyStripeSignature(body.replace("paid", "void"), header("whsec_x"), "whsec_x", t)).toEqual({ ok: false, reason: "mismatch" });
    expect(verifyStripeSignature(body, header("whsec_x"), "whsec_x", t + 301)).toEqual({ ok: false, reason: "expired" });
    expect(verifyStripeSignature(body, "garbage", "whsec_x", t)).toEqual({ ok: false, reason: "malformed" });
    expect(verifyStripeSignature(body, null, "whsec_x", t)).toEqual({ ok: false, reason: "missing" });
    expect(verifyStripeSignature(body, header("whsec_x"), null, t)).toEqual({ ok: false, reason: "missing" });
  });
});

describe("Stripe form encoding", () => {
  it("encodes nested objects the way Stripe expects", () => {
    const f = stripeForm({ mode: "subscription", line_items: { 0: { price: "price_1", quantity: 1 } }, subscription_data: { metadata: { organizationId: "5" } }, skip: undefined });
    expect(f.get("line_items[0][price]")).toBe("price_1");
    expect(f.get("line_items[0][quantity]")).toBe("1");
    expect(f.get("subscription_data[metadata][organizationId]")).toBe("5");
    expect(f.has("skip")).toBe(false);
  });
});
