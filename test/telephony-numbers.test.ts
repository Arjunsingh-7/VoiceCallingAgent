import { describe, expect, it } from "vitest";
import { NumberSetupError, credentialBody, parseAddNumberForm, phoneNumberBody, withId } from "../src/lib/telephony/numbers-core";

const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};
const noKeys = { vonageApiKey: null, vonageApiSecret: null, telnyxApiKey: null };
const opts = { credentialId: "cred-1", assistantId: "asst-1", server: { url: "https://x/api/hooks/k/vapi" }, name: "Sales line Twilio" };

describe("add phone number", () => {
  it("validates a Twilio number and builds the Vapi body without a credential", () => {
    const r = parseAddNumberForm(form({ provider: "twilio", number: "+91 98765 43210", twilioAccountSid: `AC${"a".repeat(32)}`, twilioAuthToken: "t".repeat(32) }));
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data).toMatchObject({ provider: "twilio", number: "+919876543210" });
    expect(credentialBody(r.data, noKeys, "n")).toBeNull();
    expect(phoneNumberBody(r.data, opts)).toMatchObject({ provider: "twilio", number: "+919876543210", assistantId: "asst-1", smsEnabled: false });
  });
  it("rejects a bad Twilio SID and a number without a country code", () => {
    const r = parseAddNumberForm(form({ provider: "twilio", number: "9876543210", twilioAccountSid: "XX1", twilioAuthToken: "t".repeat(32) }));
    expect(r.success).toBe(false);
  });
  it("Vonage / Telnyx use the form keys, else the saved ones, else ask for them", () => {
    const v = parseAddNumberForm(form({ provider: "vonage", number: "+14155550123" }));
    expect(v.success).toBe(true);
    if (!v.success) return;
    expect(() => credentialBody(v.data, noKeys, "n")).toThrow(NumberSetupError);
    expect(credentialBody(v.data, { ...noKeys, vonageApiKey: "k", vonageApiSecret: "s" }, "n")).toEqual({ provider: "vonage", apiKey: "k", apiSecret: "s", name: "n" });
    expect(phoneNumberBody(v.data, opts)).toMatchObject({ provider: "vonage", credentialId: "cred-1", number: "+14155550123" });
    const t = parseAddNumberForm(form({ provider: "telnyx", number: "+14155550123", apiKey: "KEY_form" }));
    if (!t.success) throw new Error("telnyx parse");
    expect(credentialBody(t.data, { ...noKeys, telnyxApiKey: "saved" }, "n")).toMatchObject({ provider: "telnyx", apiKey: "KEY_form" });
  });
  it("SIP trunk (Exotel / Smartflo / Plivo) builds byo-sip-trunk + byo-phone-number", () => {
    const r = parseAddNumberForm(form({ provider: "sip", carrier: "exotel", number: "08012345678", gateway: "SIP.Exotel.com:5060", username: "u", password: "p", inbound: "on" }));
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(credentialBody(r.data, noKeys, "n")).toEqual({
      provider: "byo-sip-trunk", name: "n", gateways: [{ ip: "sip.exotel.com:5060", inboundEnabled: true }], outboundLeadingPlusEnabled: false,
      outboundAuthenticationPlan: { authUsername: "u", authPassword: "p" },
    });
    expect(phoneNumberBody(r.data, opts)).toMatchObject({ provider: "byo-phone-number", credentialId: "cred-1", numberE164CheckEnabled: false });
    expect(parseAddNumberForm(form({ provider: "sip", carrier: "other", number: "+911234567", gateway: "https://evil/path" })).success).toBe(false);
  });
  it("free Vapi number needs a 3-digit US area code", () => {
    const r = parseAddNumberForm(form({ provider: "vapi", areaCode: "415" }));
    if (!r.success) throw new Error("vapi parse");
    expect(phoneNumberBody(r.data, opts)).toMatchObject({ provider: "vapi", numberDesiredAreaCode: "415" });
    expect(parseAddNumberForm(form({ provider: "vapi", areaCode: "41" })).success).toBe(false);
    expect(parseAddNumberForm(form({ provider: "plivo", number: "+1" })).success).toBe(false);
  });
  it("adds / removes an id in the agent's number list without duplicates", () => {
    expect(withId(null, "a", true)).toBe("a");
    expect(withId("a, b", "a", true)).toBe("b,a");
    expect(withId("a,b", "a", false)).toBe("b");
    expect(withId("a", "a", false)).toBeNull();
    expect(() => withId(Array.from({ length: 11 }, (_, i) => `${i}`.padEnd(36, "x")).join(","), "new".padEnd(36, "y"), true)).toThrow(NumberSetupError);
  });
});
