import { describe, expect, it } from "vitest";
import { buildSystemPrompt, buildTranscriber, buildTurnTaking, buildVoice, type AgentSettings } from "../src/lib/agent-config";
import { INDUSTRIES, INDUSTRY_IDS, allowedFieldKeys, industryOf } from "../src/lib/industries";

const base: AgentSettings = {
  businessName: "Sunrise Realty", agentName: "Riya", agentInstructions: "Mention free pickup for site visits.", language: "multi",
  voiceProvider: "azure", voiceId: "hi-IN-SwaraNeural", voiceModel: null, voiceSpeed: 1, llmModel: "gpt-4o-mini",
  timezone: "Asia/Kolkata", followUpHours: 24, transferNumber: null,
};

describe("industry templates", () => {
  it("has the six requested industries plus a general one, each complete", () => {
    expect([...INDUSTRY_IDS].sort()).toEqual(["custom", "education", "field_services", "general", "healthcare", "household", "marketing", "real_estate", "travel"]);
    for (const id of INDUSTRY_IDS) {
      const i = INDUSTRIES[id];
      expect(i.goals.length).toBeGreaterThan(1);
      expect(i.greeting).toContain("{{businessName}}");
      expect(i.sampleFaq).toMatch(/^# /);
      expect(new Set(i.collect.map((f) => f.key)).size).toBe(i.collect.length);
    }
    expect(industryOf("nonsense").id).toBe("general");
  });
  it("healthcare puts emergencies first and never diagnoses", () => {
    const p = buildSystemPrompt(base, "healthcare");
    expect(p).toMatch(/EMERGENCY FIRST/);
    expect(p).toMatch(/Never diagnose/);
  });
  it("only accepts the lead-detail keys of the organization's industry", () => {
    const keys = allowedFieldKeys(industryOf("real_estate"));
    expect(keys.has("budget")).toBe(true);
    expect(keys.has("travel_dates")).toBe(false);
  });
});

describe("agent prompt", () => {
  it("combines identity, industry goals, details to collect, rules and the business's own instructions", () => {
    const p = buildSystemPrompt(base, "real_estate");
    expect(p).toContain("You are Riya");
    expect(p).toContain("Sunrise Realty");
    expect(p).toContain("budget");
    expect(p).toContain("Site visit".toLowerCase());
    expect(p).toContain("Mention free pickup");
    expect(p).toContain('"Asia/Kolkata"');
  });
  it("asks for Hindi in Devanagari so the voice pronounces it clearly", () => {
    expect(buildSystemPrompt({ ...base, language: "multi" }, "general")).toMatch(/Devanagari/);
    expect(buildSystemPrompt({ ...base, language: "hi" }, "general")).toMatch(/Devanagari/);
    expect(buildSystemPrompt({ ...base, language: "en" }, "general")).toMatch(/Speak English only/);
  });
  it("offers live transfer only when a hand-over number is set", () => {
    expect(buildSystemPrompt(base, "general")).not.toMatch(/transferCall/);
    expect(buildSystemPrompt({ ...base, transferNumber: "+919800000000" }, "general")).toMatch(/transferCall/);
  });
});

describe("voice settings", () => {
  it("defaults to a human-sounding Indian voice (Vapi Naina, voice version 2)", () => {
    expect(buildVoice({ ...base, voiceProvider: "vapi", voiceId: "Naina" })).toEqual({ provider: "vapi", voiceId: "Naina", version: 2, chunkPlan: { enabled: true, minCharacters: 30 } });
    expect(buildVoice({ ...base, voiceProvider: "vapi", voiceId: "Rohan" })).not.toHaveProperty("version");
  });
  it("keeps the clear Azure voice as the standard option", () => {
    expect(buildVoice(base)).toEqual({ provider: "azure", voiceId: "hi-IN-SwaraNeural", speed: 1, chunkPlan: { enabled: true, minCharacters: 30 } });
  });
  it("ElevenLabs: expressive settings, safe speed limits; v3 conversational uses stability only", () => {
    const v = buildVoice({ ...base, voiceProvider: "11labs", voiceId: "abc", voiceSpeed: 3 });
    expect(v).toMatchObject({ provider: "11labs", model: "eleven_flash_v2_5", stability: 0.45, useSpeakerBoost: true, speed: 1.2, optimizeStreamingLatency: 2 });
    expect(buildVoice({ ...base, voiceProvider: "11labs", voiceId: "abc", voiceModel: "eleven_v3_conversational" })).toEqual({ provider: "11labs", voiceId: "abc", model: "eleven_v3_conversational", stability: 0.5, chunkPlan: { enabled: true, minCharacters: 30 } });
  });
  it("Cartesia Sonic 3.6 speaks Hindi for Hindi and Hinglish agents", () => {
    expect(buildVoice({ ...base, voiceProvider: "cartesia", voiceId: "v1" })).toMatchObject({ provider: "cartesia", model: "sonic-3.6", language: "hi" });
    expect(buildVoice({ ...base, voiceProvider: "cartesia", voiceId: "v1", language: "en" })).toMatchObject({ language: "en" });
  });
  it("tells the agent to talk like a person, in everyday Hinglish", () => {
    const p = buildSystemPrompt(base, "real_estate");
    expect(p).toMatch(/Talk like a real person/);
    expect(p).toMatch(/never formal or bookish Hindi/);
  });
  it("transcribes English + Hindi together with Deepgram Nova-3", () => {
    expect(buildTranscriber(base)).toMatchObject({ provider: "deepgram", model: "nova-3", language: "multi" });
    expect(buildTranscriber({ ...base, language: "hi" }).language).toBe("hi");
    expect(buildTranscriber({ ...base, language: "en" }).language).toBe("en");
  });
  it("denoises and ignores short noises so the agent is not cut off mid-sentence", () => {
    const t = buildTurnTaking() as { stopSpeakingPlan: { voiceSeconds: number; acknowledgementPhrases: string[] }; backgroundSpeechDenoisingPlan: unknown };
    expect(t.stopSpeakingPlan.voiceSeconds).toBeGreaterThanOrEqual(0.3);
    expect(t.stopSpeakingPlan.acknowledgementPhrases).toContain("haan");
    expect(t.backgroundSpeechDenoisingPlan).toBeTruthy();
  });
});
