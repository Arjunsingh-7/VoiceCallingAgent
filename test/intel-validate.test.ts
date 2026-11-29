import { describe, expect, it } from "vitest";
import type { FieldDef, FieldType } from "../src/lib/intel/types";
import { matchOption, parseDate, parseNumber, parseYesNo, validateAnswer } from "../src/lib/intel/validate";

const field = (type: FieldType, extra: Partial<FieldDef> = {}): FieldDef => ({
  id: "f", key: "k", label: "Label", prompt: "Ask", type, required: false, options: [], validation: {}, position: 0, conditions: [], ...extra,
});
const now = new Date("2026-11-30T06:00:00Z"); // Monday 30 Nov 2026, 11:30 IST
const opts = { now, timezone: "Asia/Kolkata", defaultCountry: "+91" };
const val = (f: FieldDef, raw: string) => validateAnswer(f, raw, opts);

describe("numbers (Indian formats, Hinglish)", () => {
  it.each([
    ["25 lakh", 2_500_000], ["1.5 crore", 15_000_000], ["50k", 50_000], ["2,50,000", 250_000], ["around 80 lakh budget", 8_000_000],
    ["2 lakh 50 thousand", 250_000], ["do lakh", 200_000], ["25 हज़ार", 25_000], ["४२", 42], ["3", 3],
  ])("%s → %d", (raw, n) => expect(parseNumber(raw)).toBe(n));
  it("rejects text without a number and applies min / max", () => {
    expect(val(field("number"), "not sure").ok).toBe(false);
    expect(val(field("number", { validation: { min: 1, max: 10 } }), "12").ok).toBe(false);
    expect(val(field("number", { validation: { min: 1, max: 10 } }), "3")).toMatchObject({ ok: true, value: 3 });
  });
});

describe("yes / no in English, Hindi and Hinglish", () => {
  it.each([["yes", true], ["haan ji", true], ["हाँ", true], ["bilkul", true], ["ji haan", true], ["no", false], ["nahi", false], ["नहीं", false], ["ji nahi", false], ["bilkul nahi", false]])(
    "%s → %s",
    (raw, b) => expect(parseYesNo(raw as string)).toBe(b),
  );
  it("does not guess on unclear answers", () => {
    expect(parseYesNo("maybe later")).toBeNull();
    expect(val(field("yes_no"), "I will think").ok).toBe(false);
  });
});

describe("dates", () => {
  it("reads ISO, Indian day/month, month names and relative days", () => {
    expect(parseDate("2026-12-05", now)).toBe("2026-12-05");
    expect(parseDate("5/12/2026", now)).toBe("2026-12-05");
    expect(parseDate("5th December", now)).toBe("2026-12-05");
    expect(parseDate("tomorrow", now)).toBe("2026-12-01");
    expect(parseDate("kal shaam", now)).toBe("2026-12-01");
    expect(parseDate("parso", now)).toBe("2026-12-02");
    expect(parseDate("aaj", now)).toBe("2026-11-30");
    expect(parseDate("saturday", now)).toBe("2026-12-05");
    expect(parseDate("31/02/2026", now)).toBeNull();
  });
  it("futureOnly rejects past dates", () => {
    expect(val(field("date", { validation: { futureOnly: true } }), "2026-11-01").ok).toBe(false);
    expect(val(field("date", { validation: { futureOnly: true } }), "kal")).toMatchObject({ ok: true, value: "2026-12-01" });
  });
});

describe("phone, email, text, location", () => {
  it("normalizes phone numbers with the default country", () => {
    expect(val(field("phone"), "98765 43210")).toMatchObject({ ok: true, value: "+919876543210" });
    expect(val(field("phone"), "+1 415 555 0123")).toMatchObject({ ok: true, value: "+14155550123" });
    expect(val(field("phone"), "123").ok).toBe(false);
  });
  it("reads spoken emails", () => {
    expect(val(field("email"), "ravi dot kumar at gmail dot com")).toMatchObject({ ok: true, value: "ravi.kumar@gmail.com" });
    expect(val(field("email"), "Ravi@Example.com")).toMatchObject({ ok: true, value: "ravi@example.com" });
    expect(val(field("email"), "no email").ok).toBe(false);
  });
  it("text lengths and patterns", () => {
    expect(val(field("short_text"), "Whitefield")).toMatchObject({ ok: true, value: "Whitefield" });
    expect(val(field("short_text", { validation: { maxLength: 5 } }), "too long text").ok).toBe(false);
    expect(val(field("custom", { validation: { pattern: "^[A-Z]{2}\\d{2}$" } }), "KA05").ok).toBe(true);
    expect(val(field("custom", { validation: { pattern: "^[A-Z]{2}\\d{2}$" } }), "hello").ok).toBe(false);
    expect(val(field("long_text"), "A long description of the leak in the kitchen")).toMatchObject({ ok: true });
    expect(val(field("location"), "Baner, Pune")).toMatchObject({ ok: true, value: "Baner, Pune" });
    expect(val(field("short_text"), "   ").ok).toBe(false);
  });
});

describe("choices", () => {
  const intent = field("single_choice", { options: ["Buy", "Rent", "Sell"] });
  it("matches options by case, words and Hinglish synonyms", () => {
    expect(matchOption("buy", ["Buy", "Rent"])).toBe("Buy");
    expect(val(intent, "I want to RENT a flat")).toMatchObject({ ok: true, value: "Rent" });
    expect(val(intent, "kharidna hai")).toMatchObject({ ok: true, value: "Buy" });
    expect(val(intent, "किराए पर चाहिए")).toMatchObject({ ok: true, value: "Rent" });
    expect(val(intent, "not decided").ok).toBe(false);
  });
  it("multiple choice returns every option mentioned", () => {
    const svc = field("multiple_choice", { options: ["SEO", "Ads", "Website"] });
    expect(val(svc, "SEO and website")).toMatchObject({ ok: true, value: ["SEO", "Website"] });
    expect(val(svc, "ads aur seo")).toMatchObject({ ok: true, value: ["Ads", "SEO"] });
    expect(val(svc, "nothing").ok).toBe(false);
  });
});
