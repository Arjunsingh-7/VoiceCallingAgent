import { describe, expect, it } from "vitest";
import { FieldInput, QuestionnaireInput, ScoringInput, checkQuestionnaire, hasCycle, keyFromLabel, moveItem } from "../src/lib/intel-admin/schema";
import { TEMPLATES } from "../src/lib/intel/templates";

const field = (over: Record<string, unknown> = {}) => ({ key: "budget", label: "Budget", prompt: "What is your budget?", type: "number", ...over });

describe("question validation", () => {
  it("accepts a well-formed question and fills defaults", () => {
    const f = FieldInput.parse(field());
    expect(f).toMatchObject({ required: false, options: [], validation: {}, conditions: [] });
  });
  it("enforces key format", () => {
    expect(FieldInput.safeParse(field({ key: "Budget" })).success).toBe(false);
    expect(FieldInput.safeParse(field({ key: "1budget" })).success).toBe(false);
    expect(FieldInput.safeParse(field({ key: "a".repeat(41) })).success).toBe(false);
    expect(FieldInput.safeParse(field({ key: "budget_2" })).success).toBe(true);
  });
  it("requires 2+ unique options for choice questions", () => {
    expect(FieldInput.safeParse(field({ type: "single_choice", options: ["Buy"] })).success).toBe(false);
    expect(FieldInput.safeParse(field({ type: "single_choice", options: ["Buy", "buy"] })).success).toBe(false);
    expect(FieldInput.safeParse(field({ type: "multiple_choice", options: ["Buy", "Rent"] })).success).toBe(true);
  });
  it("validates validation rules", () => {
    expect(FieldInput.safeParse(field({ validation: { min: 10, max: 5 } })).success).toBe(false);
    expect(FieldInput.safeParse(field({ validation: { pattern: "([" } })).success).toBe(false);
    expect(FieldInput.safeParse(field({ validation: { unknown: 1 } })).success).toBe(false);
    expect(FieldInput.safeParse(field({ type: "date", validation: { futureOnly: true } })).success).toBe(true);
  });
  it("rejects self-dependent and value-less conditions", () => {
    expect(FieldInput.safeParse(field({ conditions: [{ dependsOnKey: "budget", operator: "answered" }] })).success).toBe(false);
    expect(FieldInput.safeParse(field({ key: "x", conditions: [{ dependsOnKey: "intent", operator: "equals", value: "" }] })).success).toBe(false);
    expect(FieldInput.safeParse(field({ key: "x", conditions: [{ dependsOnKey: "intent", operator: "answered" }] })).success).toBe(true);
  });
});

describe("questionnaire checks", () => {
  it("conditions must point to an earlier question; keys unique; scoring keys exist", () => {
    const a = { key: "intent", conditions: [] };
    const b = { key: "budget", conditions: [{ dependsOnKey: "intent" }] };
    expect(checkQuestionnaire([a, b])).toEqual([]);
    expect(checkQuestionnaire([b, a])[0]).toMatch(/earlier question/);
    expect(checkQuestionnaire([a, a])[0]).toMatch(/Two questions/);
    expect(checkQuestionnaire([a], { rules: [{ fieldKey: "nope" }] })[0]).toMatch(/scoring rule/);
  });
  it("detects cycles", () => {
    expect(hasCycle({ a: ["b"], b: ["a"] })).toBe(true);
    expect(hasCycle({ a: [], b: ["a"], c: ["a", "b"] })).toBe(false);
  });
  it("scoring thresholds must be ordered", () => {
    expect(ScoringInput.safeParse({ rules: [], thresholds: { hot: 30, warm: 60 } }).success).toBe(false);
    expect(ScoringInput.parse({}).thresholds).toEqual({ hot: 70, warm: 40 });
  });
  it("every built-in template is a valid questionnaire", () => {
    for (const t of TEMPLATES) {
      const q = QuestionnaireInput.parse({ name: t.name, description: t.description, fields: t.fields, scoring: t.scoring });
      expect(checkQuestionnaire(q.fields, q.scoring)).toEqual([]);
    }
  });
  it("helpers", () => {
    expect(keyFromLabel("Budget (₹ lakh)")).toBe("budget_lakh");
    expect(keyFromLabel("2 BHK?")).toBe("q_2_bhk");
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
  });
});
