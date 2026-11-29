import { describe, expect, it } from "vitest";
import { DEMO_INDUSTRIES, DEMO_PROFILES } from "@/lib/demo-content";
import { EMPTY_STATE, cleanState, demoReply, detectLang, greeting, searchDemo } from "@/lib/demo-bot";

describe("demo bot", () => {
  it("detects Hindi from Devanagari or Hinglish", () => {
    expect(detectLang("मुझे flat चाहिए")).toBe("hi");
    expect(detectLang("mujhe 2bhk chahiye kitna hai")).toBe("hi");
    expect(detectLang("Do you have 2 BHK flats?")).toBe("en");
  });

  it("answers FAQ questions for every industry", () => {
    expect(demoReply("real_estate", "Is a home loan available?", EMPTY_STATE).reply).toMatch(/SBI/);
    expect(demoReply("real_estate", "2 BHK ki price kitni hai?", EMPTY_STATE).reply).toMatch(/78 lakh/);
    expect(demoReply("travel", "Do you help with visas?", EMPTY_STATE).reply).toMatch(/visa/i);
    expect(demoReply("healthcare", "What are the clinic timings?", EMPTY_STATE).reply).toMatch(/9 am to 8 pm/);
    expect(demoReply("household", "AC service charges?", EMPTY_STATE).reply).toMatch(/549/);
    expect(demoReply("field_services", "Do you have an annual maintenance plan?", EMPTY_STATE).reply).toMatch(/2,999/);
    expect(demoReply("marketing", "How much do Google Ads cost?", EMPTY_STATE).reply).toMatch(/15,000/);
    for (const i of DEMO_INDUSTRIES) expect(searchDemo(i, DEMO_PROFILES[i].suggestions[0])).not.toBeNull();
  });

  it("does not guess when the FAQ has no answer", () => {
    const r = demoReply("real_estate", "Do you sell cars in Mumbai?", EMPTY_STATE);
    expect(r.intent).toBe("unknown");
  });

  it("books by asking the industry's questions one at a time", () => {
    const p = DEMO_PROFILES.real_estate;
    let r = demoReply("real_estate", "I want to book a site visit", EMPTY_STATE);
    expect(r.intent).toBe("booking");
    expect(r.state.step).toBe(0);
    const answers = ["buy", "Whitefield", "80 lakh", "Saturday 11 am"];
    for (const [i, a] of answers.entries()) {
      r = demoReply("real_estate", a, r.state);
      if (i < answers.length - 1) {
        expect(r.intent).toBe("collecting");
        expect(r.reply).toBe(p.bookingFields[i + 1].ask);
      }
    }
    expect(r.intent).toBe("booked");
    expect(r.reply).toMatch(/Whitefield/);
    expect(r.reply).toMatch(/Saturday 11 am/);
    expect(r.state.step).toBeNull();
  });

  it("answers a question in the middle of a booking, then asks again", () => {
    const r1 = demoReply("real_estate", "book a site visit", EMPTY_STATE);
    const r2 = demoReply("real_estate", "Is a home loan available?", r1.state);
    expect(r2.reply).toMatch(/SBI/);
    expect(r2.reply).toMatch(/buy, rent or sell/);
    expect(r2.state.step).toBe(0);
  });

  it("cancels a booking", () => {
    const r1 = demoReply("travel", "I want to book a consultation", EMPTY_STATE);
    expect(demoReply("travel", "cancel", r1.state)).toMatchObject({ intent: "cancel", state: EMPTY_STATE });
  });

  it("sends clinic emergencies to emergency services first", () => {
    const r = demoReply("healthcare", "my father has chest pain", EMPTY_STATE);
    expect(r.intent).toBe("emergency");
    expect(r.reply).toMatch(/112/);
    expect(demoReply("healthcare", "papa ko seene me dard hai", EMPTY_STATE).intent).toBe("emergency");
  });

  it("replies in Hindi with the agent's gender", () => {
    expect(greeting("real_estate", "hi")).toContain("बोल रही हूँ");
    expect(greeting("travel", "hi")).toContain("बोल रहा हूँ");
    expect(greeting("travel", "hi")).toContain("सकता हूँ");
    const r = demoReply("travel", "मुझे trip book करनी है", EMPTY_STATE);
    expect(r.lang).toBe("hi");
    expect(r.reply).toContain("देता हूँ");
  });

  it("hands over to a person and says goodbye", () => {
    expect(demoReply("marketing", "Can I talk to a real person?", EMPTY_STATE).intent).toBe("human");
    expect(demoReply("marketing", "ok bye", EMPTY_STATE).intent).toBe("bye");
    expect(demoReply("marketing", "hello", EMPTY_STATE).intent).toBe("greeting");
  });

  it("ignores tampered state from the browser", () => {
    expect(cleanState("real_estate", { step: 99, answers: { evil: "x", budget: 5 } })).toEqual({ step: null, answers: {} });
    expect(cleanState("real_estate", { step: 1, answers: { intent: "buy".repeat(100) } }).answers.intent.length).toBeLessThanOrEqual(120);
    expect(cleanState("real_estate", "nonsense")).toEqual(EMPTY_STATE);
  });

  it("keeps Hindi for short answers in a Hindi conversation", () => {
    const r1 = demoReply("real_estate", "mujhe site visit book karni hai", EMPTY_STATE);
    expect(r1.lang).toBe("hi");
    const r2 = demoReply("real_estate", "kharidna hai", r1.state);
    expect(r2.lang).toBe("hi");
    const r3 = demoReply("real_estate", "Whitefield", r2.state);
    expect(r3.lang).toBe("hi");
    expect(r3.reply).toContain("budget");
    const r4 = demoReply("real_estate", "What is the price of a 3 BHK flat in your projects?", { ...r3.state, step: null });
    expect(r4.lang).toBe("en");
  });

  it("answers a price question about a bookable thing without starting a booking", () => {
    const r1 = demoReply("healthcare", "Consultation fee kitni hai?", EMPTY_STATE);
    expect(r1.intent).toBe("answer");
    expect(r1.reply).toMatch(/600 rupees/);
    expect(r1.state.step).toBeNull();
    const r2 = demoReply("healthcare", "mujhe appointment book karna hai", r1.state);
    expect(r2.intent).toBe("booking");
    expect(r2.state.step).toBe(0);
    // Asking to book again mid-booking is not saved as the patient's name.
    const r3 = demoReply("healthcare", "book appointment please", r2.state);
    expect(r3.state).toMatchObject({ step: 0, answers: {} });
    const r4 = demoReply("healthcare", "Sunita Rao", r3.state);
    expect(r4.state.answers.patient_name).toBe("Sunita Rao");
    expect(demoReply("household", "I need a plumber tomorrow", EMPTY_STATE).intent).toBe("booking");
    expect(demoReply("real_estate", "Can I visit the site?", EMPTY_STATE).intent).toBe("answer");
  });
});
