import { describe, expect, it } from "vitest";
import { CURATED_VOICES, curatedVoice, customerMessage, customerSyncLog, friendlyEndedReason, mentionsProvider, voiceDisplayName } from "../src/lib/white-label";

describe("white-label helpers", () => {
  it("spots provider and model names, but not ordinary words", () => {
    expect(mentionsProvider("Vapi 401: invalid key")).toBe(true);
    expect(mentionsProvider("pipeline-error-openai-llm-failed")).toBe(true);
    expect(mentionsProvider("twilio-failed-to-connect-call")).toBe(true);
    expect(mentionsProvider("gpt-4.1-mini")).toBe(true);
    expect(mentionsProvider("Outside calling hours (09:00–21:00).")).toBe(false);
    expect(mentionsProvider("We make daily calls to your leads")).toBe(false);
  });

  it("replaces provider errors with a generic message for customers", () => {
    expect(customerMessage("Vapi unreachable: timeout", "Try again.")).toBe("Try again.");
    expect(customerMessage("This contact asked not to be called.")).toBe("This contact asked not to be called.");
    expect(customerSyncLog(['Desk: assistant "Desk" updated (English, voice hi-IN-SwaraNeural).', "Inbound calls now go through Vapi first."]))
      .toEqual(["Desk: agent updated (English)."]);
    expect(customerSyncLog(["Vapi only"])).toHaveLength(1);
  });

  it("offers curated voices by friendly name and resolves them on the server", () => {
    expect(CURATED_VOICES.length).toBeGreaterThan(5);
    expect(CURATED_VOICES.every((v) => !mentionsProvider(`${v.name} ${v.description}`))).toBe(true);
    expect(curatedVoice("vapi:Naina")).toEqual({ provider: "vapi", voiceId: "Naina" });
    expect(curatedVoice("11labs:abc123")).toBeNull();
    expect(voiceDisplayName("azure", "hi-IN-SwaraNeural")).toBe("Swara");
    expect(voiceDisplayName("11labs", "xyz")).toMatch(/Custom voice/);
  });

  it("explains why a call ended without provider codes", () => {
    expect(friendlyEndedReason("customer-ended-call")).toBe("Caller hung up");
    expect(friendlyEndedReason("pipeline-error-openai-llm-failed")).toBe("Technical issue");
    expect(friendlyEndedReason("Vapi: 402 credits")).toBe("Technical issue");
    expect(friendlyEndedReason("some-new-reason")).toBe("Some new reason");
    expect(friendlyEndedReason(null)).toBeNull();
  });
});
