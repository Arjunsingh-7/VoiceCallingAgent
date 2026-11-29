import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MAX_RECHARGE_PAISE, RECHARGE_PURPOSE, orderCredit, validateRecharge, verifyOrderSignature } from "../src/lib/billing/razorpay-orders";

const sign = (secret: string, orderId: string, paymentId: string) => createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");

describe("wallet recharge with Razorpay orders", () => {
  it("accepts only Razorpay's checkout signature for this order and payment", () => {
    const secret = "test_secret_123";
    const good = sign(secret, "order_ABC", "pay_XYZ");
    expect(verifyOrderSignature("order_ABC", "pay_XYZ", good, secret)).toBe(true);
    expect(verifyOrderSignature("order_ABC", "pay_OTHER", good, secret)).toBe(false); // another payment
    expect(verifyOrderSignature("order_OTHER", "pay_XYZ", good, secret)).toBe(false); // another order
    expect(verifyOrderSignature("order_ABC", "pay_XYZ", sign("wrong", "order_ABC", "pay_XYZ"), secret)).toBe(false);
    expect(verifyOrderSignature("order_ABC", "pay_XYZ", "not-hex", secret)).toBe(false);
    expect(verifyOrderSignature("order_ABC", "pay_XYZ", good, null)).toBe(false); // keys not configured
    expect(verifyOrderSignature("", "pay_XYZ", good, secret)).toBe(false);
  });

  it("validates the recharge amount", () => {
    expect(validateRecharge(50_000, 50_000)).toEqual({ ok: true, creditPaise: 50_000 });
    expect(validateRecharge(49_900, 50_000).ok).toBe(false); // below the minimum
    expect(validateRecharge(50_050, 50_000).ok).toBe(false); // not whole rupees
    expect(validateRecharge(0, 100).ok).toBe(false);
    expect(validateRecharge(-10_000, 100).ok).toBe(false);
    expect(validateRecharge(null, 100).ok).toBe(false);
    expect(validateRecharge(1.5, 100).ok).toBe(false);
    expect(validateRecharge(MAX_RECHARGE_PAISE + 100, 100).ok).toBe(false);
    const low = validateRecharge(10_000, 50_000);
    expect(!low.ok && low.error).toMatch(/₹500/);
  });

  it("reads the credit only from server-written recharge notes", () => {
    const notes = { purpose: RECHARGE_PURPOSE, orgId: "7", creditPaise: "100000" };
    expect(orderCredit({ amount: 118_000, notes })).toEqual({ orgId: 7, creditPaise: 100_000 }); // GST on top
    expect(orderCredit({ amount: 100_000, notes })).toEqual({ orgId: 7, creditPaise: 100_000 });
    expect(orderCredit({ amount: 99_000, notes })).toBeNull(); // paid less than the credit
    expect(orderCredit({ amount: 100_000, notes: { ...notes, purpose: "other" } })).toBeNull();
    expect(orderCredit({ amount: 100_000, notes: { ...notes, orgId: "x" } })).toBeNull();
    expect(orderCredit({ amount: 100_000, notes: [] })).toBeNull(); // Razorpay sends [] for no notes
    expect(orderCredit({ amount: 100_000 })).toBeNull();
  });
});
