import { describe, expect, it } from "vitest";
import { paiseToInput, parseAdjustment, parseCommercials, parseModel, parsePricing } from "../src/lib/admin/forms";

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("admin console forms", () => {
  it("adds and deducts rupees as paise with a reason", () => {
    const add = parseAdjustment(fd({ direction: "add", kind: "bonus", amount: "1,500.50", note: "Diwali offer" }));
    expect(add.success && add.data.signedPaise).toBe(150050);
    const deduct = parseAdjustment(fd({ direction: "deduct", kind: "adjustment", amount: "200", note: "Duplicate credit" }));
    expect(deduct.success && deduct.data.signedPaise).toBe(-20000);
    expect(parseAdjustment(fd({ direction: "deduct", kind: "bonus", amount: "200", note: "nope" })).success).toBe(false);
    expect(parseAdjustment(fd({ direction: "add", kind: "adjustment", amount: "0", note: "zero" })).success).toBe(false);
    expect(parseAdjustment(fd({ direction: "add", kind: "adjustment", amount: "abc", note: "bad" })).success).toBe(false);
    expect(parseAdjustment(fd({ direction: "add", kind: "adjustment", amount: "10", note: "" })).success).toBe(false);
  });

  it("rate blank means the platform default", () => {
    const r = parseCommercials(fd({ rate: "", creditLimit: "" }));
    expect(r.success && r.data).toEqual({ ratePaise: null, creditLimitPaise: null });
    const s = parseCommercials(fd({ rate: "4.5", creditLimit: "100" }));
    expect(s.success && s.data).toEqual({ ratePaise: 450, creditLimitPaise: 10000 });
    expect(parseCommercials(fd({ rate: "-1", creditLimit: "" })).success).toBe(false);
  });

  it("only accepts a model of the chosen provider", () => {
    expect(parseModel(fd({ llmProvider: "openai", llmModel: "gpt-4.1-mini", voiceId: "" })).success).toBe(true);
    expect(parseModel(fd({ llmProvider: "openai", llmModel: "not-a-model", voiceId: "" })).success).toBe(false);
    expect(parseModel(fd({ llmProvider: "nope", llmModel: "gpt-4.1-mini", voiceId: "" })).success).toBe(false);
    expect(parseModel(fd({ llmProvider: "openai", llmModel: "gpt-4.1-mini", voiceId: "Nobody" })).success).toBe(false);
  });

  it("parses the platform pricing", () => {
    const f = fd({ defaultRate: "6", billingStep: "60", minRecharge: "500", welcomeCredit: "50", lowBalance: "200", gstPercent: "18", billTestCalls: "on" });
    const r = parsePricing(f);
    expect(r.success && r.data).toEqual({ defaultRatePaise: 600, billingStepSeconds: 60, minRechargePaise: 50000, welcomeCreditPaise: 5000, lowBalancePaise: 20000, billTestCalls: true, gstPercent: 18 });
    expect(parsePricing(fd({ defaultRate: "6", billingStep: "30", minRecharge: "500" })).success).toBe(false);
    expect(parsePricing(fd({ defaultRate: "6", billingStep: "60", minRecharge: "500", gstPercent: "40" })).success).toBe(false);
    expect(paiseToInput(650)).toBe("6.5");
    expect(paiseToInput(null)).toBe("");
  });
});
