import { describe, expect, it } from "vitest";
import { isFieldActive, matches } from "../src/lib/intel/conditions";
import { detectSignals, findEvidence } from "../src/lib/intel/evidence";
import { analysisPlanFor, questionnairePrompt } from "../src/lib/intel/prompt";
import { scoreLead } from "../src/lib/intel/scoring";
import { TEMPLATES } from "../src/lib/intel/templates";
import { FIELD_TYPES, type FieldDef, type QuestionnaireDef } from "../src/lib/intel/types";
import { nextActionFor } from "../src/lib/intel/analyze";
import { buildSystemPrompt, firstMessage, type AgentSettings } from "../src/lib/agent-config";

const fd = (key: string, extra: Partial<FieldDef> = {}): FieldDef => ({
  id: key, key, label: key, prompt: `Ask about ${key}`, type: "short_text", required: false, options: [], validation: {}, position: 0, conditions: [], ...extra,
});

const def: QuestionnaireDef = {
  id: "q1",
  name: "Buyer qualification",
  fields: [
    fd("intent", { type: "single_choice", options: ["Buy", "Rent"], required: true, position: 0 }),
    fd("budget", { type: "number", required: true, position: 1 }),
    fd("loan", { type: "yes_no", position: 2, conditions: [{ dependsOnKey: "intent", operator: "equals", value: "Buy" }] }),
  ],
  scoring: {
    rules: [
      { fieldKey: "budget", operator: "gt", value: "5000000", points: 20, reason: "Budget above 50 lakh" },
      { fieldKey: "intent", operator: "equals", value: "Rent", points: -60, reason: "Only buyers wanted" },
    ],
    thresholds: { hot: 70, warm: 40 },
  },
};

describe("conditions", () => {
  it("asks a question only when its condition holds", () => {
    expect(isFieldActive(def.fields[2], { intent: "Buy" })).toBe(true);
    expect(isFieldActive(def.fields[2], { intent: "Rent" })).toBe(false);
    expect(isFieldActive(def.fields[2], {})).toBe(false);
  });
  it("supports every operator", () => {
    expect(matches(3_000_000, "gt", "25 lakh")).toBe(true);
    expect(matches(3_000_000, "lt", "25 lakh")).toBe(false);
    expect(matches(["SEO", "Ads"], "contains", "ads")).toBe(true);
    expect(matches(true, "equals", "yes")).toBe(true);
    expect(matches("Buy", "not_equals", "Rent")).toBe(true);
    expect(matches(undefined, "answered", null)).toBe(false);
    expect(matches("x", "answered", null)).toBe(true);
  });
});

describe("explainable lead scoring", () => {
  const sig = { interest: "high" as const, callbackRequested: false, notInterested: false, appointmentBooked: true, objections: [] };
  it("adds every point with a reason and qualifies complete hot leads", () => {
    const s = scoreLead(def, { intent: "Buy", budget: 8_000_000 }, sig);
    expect(s.reasons.map((r) => r.reason)).toEqual(expect.arrayContaining(["Budget above 50 lakh", "Appointment booked on the call", "Caller showed strong interest", "2 of 2 required questions answered"]));
    expect(s.score).toBe(Math.min(100, 20 + 20 + 30 + 25));
    expect(s.status).toBe("qualified");
    expect(s.reasons.reduce((n, r) => n + r.points, 0)).toBeGreaterThanOrEqual(s.score);
  });
  it("hot (not qualified) when a required answer is missing; warm below the hot threshold", () => {
    const s = scoreLead(def, { intent: "Buy" }, sig);
    expect(s.requiredAnswered).toBe(1);
    expect(s.score).toBe(10 + 30 + 25);
    expect(s.status).toBe("warm");
    const lower = { ...def, scoring: { ...def.scoring, thresholds: { hot: 60, warm: 30 } } };
    expect(scoreLead(lower, { intent: "Buy" }, sig).status).toBe("hot");
  });
  it("knock-out rules disqualify, not-interested wins, callback and cold", () => {
    expect(scoreLead(def, { intent: "Rent", budget: 100 }, sig).status).toBe("disqualified");
    expect(scoreLead(def, { intent: "Buy" }, { ...sig, notInterested: true }).status).toBe("not_interested");
    const quiet = { interest: "low" as const, callbackRequested: true, notInterested: false, appointmentBooked: false, objections: ["price too high"] };
    const cb = scoreLead(def, {}, quiet);
    expect(cb.status).toBe("callback_required");
    expect(cb.reasons.some((r) => r.reason === "Objection: price too high" && r.points === -5)).toBe(true);
    expect(scoreLead(null, {}, { ...quiet, callbackRequested: false }).status).toBe("cold");
  });
});

describe("evidence: answers are verified only from the customer's own words", () => {
  const customer = ["haan ji, mujhe flat kharidna hai", "budget around 80 lakh hai", "मेरा नाम रवि है", "Whitefield side"];
  it("finds the supporting line (English, Hinglish, numbers, Devanagari ↔ Latin)", () => {
    expect(findEvidence("Whitefield", customer)).toBe("Whitefield side");
    expect(findEvidence(8_000_000, customer)).toBe("budget around 80 lakh hai");
    expect(findEvidence("kharidna hai", customer)).toBe("haan ji, mujhe flat kharidna hai");
    expect(findEvidence("ravi", customer)).toBe("मेरा नाम रवि है");
  });
  it("never invents: values the customer did not say have no evidence", () => {
    expect(findEvidence("Koramangala", customer)).toBeNull();
    expect(findEvidence(5_000_000, customer)).toBeNull();
    expect(findEvidence("", customer)).toBeNull();
    expect(findEvidence("Whitefield", [])).toBeNull();
  });
  it("detects interest, callbacks, objections and refusals in three languages", () => {
    expect(detectSignals(["I am very interested, when can I visit?"]).interest).toBe("high");
    expect(detectSignals(["abhi busy hoon, baad mein call karna"]).callbackRequested).toBe(true);
    expect(detectSignals(["mujhe nahi chahiye, interested nahi"]).notInterested).toBe(true);
    expect(detectSignals(["this is too expensive for me"]).objections).toContain("price too high");
    expect(detectSignals(["पहले से है हमारे पास"]).objections).toContain("already has a provider");
  });
});

describe("prompt, analysis plan, templates", () => {
  const base: AgentSettings = {
    businessName: "Skyline", agentName: "Riya", agentInstructions: null, language: "multi", voiceProvider: "vapi", voiceId: "Naina",
    voiceModel: null, voiceSpeed: 1, llmModel: "gpt-4o-mini", timezone: "Asia/Kolkata", followUpHours: 24, transferNumber: null,
  };
  it("lists every question with its key, type and condition, and forbids guessing", () => {
    const p = questionnairePrompt(def);
    expect(p).toContain("[intent]");
    expect(p).toContain("one of: Buy | Rent");
    expect(p).toContain('only if "intent" is Buy');
    expect(p).toMatch(/Never invent/);
    expect(p).toMatch(/record_answer/);
  });
  it("replaces the industry details list in the agent prompt", () => {
    const withQ = buildSystemPrompt(base, "real_estate", null, questionnairePrompt(def));
    expect(withQ).toContain("Buyer qualification");
    expect(withQ).not.toContain("[Details to collect naturally");
    expect(buildSystemPrompt(base, "real_estate")).toContain("[Details to collect naturally");
  });
  it("adds a recording disclosure in the agent's language", () => {
    expect(firstMessage(base, "general", { disclosure: true })).toMatch(/may be recorded/);
    expect(firstMessage({ ...base, language: "hi" }, "general", { disclosure: true })).toMatch(/रिकॉर्ड/);
    expect(firstMessage(base, "general")).not.toMatch(/recorded/);
  });
  it("builds a Vapi structured-data schema from the questions", () => {
    const plan = analysisPlanFor(def) as { structuredDataPlan: { enabled: boolean; schema: { properties: Record<string, { type: string; enum?: string[] }> } } };
    expect(plan.structuredDataPlan.enabled).toBe(true);
    expect(plan.structuredDataPlan.schema.properties.intent).toMatchObject({ type: "string", enum: ["Buy", "Rent"] });
    expect(plan.structuredDataPlan.schema.properties.budget.type).toBe("number");
    expect(plan.structuredDataPlan.schema.properties.loan.type).toBe("boolean");
  });
  it("ships a valid template per industry", () => {
    expect(new Set(TEMPLATES.map((t) => t.industry))).toEqual(new Set(["general", "real_estate", "travel", "healthcare", "household", "field_services", "marketing", "education", "custom"]));
    for (const t of TEMPLATES) {
      expect(new Set(t.fields.map((f) => f.key)).size).toBe(t.fields.length);
      for (const f of t.fields) expect(FIELD_TYPES).toContain(f.type);
      expect(t.fields.map((f) => f.position)).toEqual(t.fields.map((_, i) => i));
    }
  });
  it("suggests a next action", () => {
    expect(nextActionFor("hot", { appointment: null, missing: [], callback: false })).toMatch(/sales team/);
    expect(nextActionFor("warm", { appointment: null, missing: ["Budget"], callback: false })).toMatch(/Budget/);
    expect(nextActionFor("not_interested", { appointment: "Sat 5 Dec", missing: [], callback: false })).toMatch(/No further calls/);
  });
});
