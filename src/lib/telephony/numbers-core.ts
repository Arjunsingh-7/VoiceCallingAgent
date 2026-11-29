import { z } from "zod";

/**
 * Pure part of "Add number": input validation and the Vapi request bodies for every supported carrier.
 * No I/O here, so it is unit-tested directly. Vapi docs: POST /credential, POST /phone-number.
 *
 *  - twilio  → phone-number { provider:"twilio", number, twilioAccountSid, twilioAuthToken }
 *  - vonage  → credential { provider:"vonage", apiKey, apiSecret } + phone-number { provider:"vonage", number, credentialId }
 *  - telnyx  → credential { provider:"telnyx", apiKey } + phone-number { provider:"telnyx", number, credentialId }
 *  - sip     → credential { provider:"byo-sip-trunk", gateways:[{ip}] … } + phone-number { provider:"byo-phone-number", credentialId, number }
 *              (Plivo, Exotel, Tata Smartflo or any SIP trunk)
 *  - vapi    → phone-number { provider:"vapi", numberDesiredAreaCode } (free, US only, inbound only)
 */

export const NUMBER_PROVIDERS = ["twilio", "vonage", "telnyx", "sip", "vapi"] as const;
export type NumberProvider = (typeof NUMBER_PROVIDERS)[number];

export const SIP_CARRIERS = ["plivo", "exotel", "tata-smartflo", "other"] as const;
export type SipCarrier = (typeof SIP_CARRIERS)[number];

export const PROVIDER_NAME: Record<NumberProvider, string> = {
  twilio: "Twilio",
  vonage: "Vonage",
  telnyx: "Telnyx",
  sip: "SIP trunk",
  vapi: "Free Vapi number",
};
export const CARRIER_NAME: Record<SipCarrier, string> = { plivo: "Plivo", exotel: "Exotel", "tata-smartflo": "Tata Smartflo", other: "Other SIP" };

const e164 = z.string().trim().regex(/^\+[1-9]\d{6,14}$/, "Enter the number in international format, e.g. +919876543210");
const label = z.string().trim().max(80).optional().transform((v) => v || undefined);
const secret = (name: string, min = 8) => z.string().trim().min(min, `${name} looks too short`).max(300);
const optSecret = z.string().trim().max(300).optional().transform((v) => v || undefined);
/** A SIP gateway: a host name or IPv4 address, optional :port. No scheme, no path. */
const host = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}(?::\d{2,5})?$|^(?:\d{1,3}\.){3}\d{1,3}(?::\d{2,5})?$/, "Enter the SIP gateway host or IP, e.g. sip.example.com");

export const addNumberSchema = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("twilio"), number: e164, label, twilioAccountSid: z.string().trim().regex(/^AC[0-9a-fA-F]{32}$/, "Twilio Account SID starts with AC and has 34 characters"), twilioAuthToken: secret("Twilio Auth Token", 16) }),
  z.object({ provider: z.literal("vonage"), number: e164, label, apiKey: optSecret, apiSecret: optSecret }),
  z.object({ provider: z.literal("telnyx"), number: e164, label, apiKey: optSecret }),
  z.object({
    provider: z.literal("sip"),
    // Some Indian virtual numbers (Exotel, Smartflo) are dialled without +: the E.164 check can be switched off.
    number: z.string().trim().regex(/^\+?[0-9]{5,15}$/, "Enter the number your SIP provider gave you (digits, optional +)"),
    label,
    carrier: z.enum(SIP_CARRIERS),
    gateway: host,
    username: optSecret,
    password: optSecret,
    inbound: z.boolean(),
  }),
  z.object({ provider: z.literal("vapi"), label, areaCode: z.string().trim().regex(/^\d{3}$/, "A US area code has 3 digits, e.g. 415") }),
]);
export type AddNumberInput = z.infer<typeof addNumberSchema>;

/** Read the add-number form. Checkbox "inbound" is "on" when ticked. */
export function parseAddNumberForm(fd: FormData) {
  const s = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : undefined;
  };
  return addNumberSchema.safeParse({
    provider: s("provider"),
    number: s("number")?.replace(/[\s()-]/g, ""),
    label: s("label"),
    twilioAccountSid: s("twilioAccountSid"),
    twilioAuthToken: s("twilioAuthToken"),
    apiKey: s("apiKey"),
    apiSecret: s("apiSecret"),
    carrier: s("carrier"),
    gateway: s("gateway"),
    username: s("username"),
    password: s("password"),
    inbound: fd.get("inbound") === "on",
    areaCode: s("areaCode"),
  });
}

/** Org-level keys saved on the Connections page (used when the form leaves them blank). */
export type CarrierKeys = { vonageApiKey: string | null; vonageApiSecret: string | null; telnyxApiKey: string | null };

export class NumberSetupError extends Error {}

/** The Vapi credential to create first, or null when the carrier needs none (Twilio, free Vapi number). */
export function credentialBody(input: AddNumberInput, keys: CarrierKeys, name: string): Record<string, unknown> | null {
  switch (input.provider) {
    case "vonage": {
      const apiKey = input.apiKey ?? keys.vonageApiKey;
      const apiSecret = input.apiSecret ?? keys.vonageApiSecret;
      if (!apiKey || !apiSecret) throw new NumberSetupError("Add your Vonage API key and secret (here or on the Connections page) first.");
      return { provider: "vonage", apiKey, apiSecret, name };
    }
    case "telnyx": {
      const apiKey = input.apiKey ?? keys.telnyxApiKey;
      if (!apiKey) throw new NumberSetupError("Add your Telnyx API key (here or on the Connections page) first.");
      return { provider: "telnyx", apiKey, name };
    }
    case "sip":
      return {
        provider: "byo-sip-trunk",
        name,
        gateways: [{ ip: input.gateway, inboundEnabled: input.inbound }],
        outboundLeadingPlusEnabled: input.number.startsWith("+"),
        ...(input.username && input.password ? { outboundAuthenticationPlan: { authUsername: input.username, authPassword: input.password } } : {}),
      };
    default:
      return null;
  }
}

/** The Vapi phone-number body. `server` sends the number's call events to this workspace's webhook. */
export function phoneNumberBody(
  input: AddNumberInput,
  opts: { credentialId: string | null; assistantId: string; server: Record<string, unknown>; name: string },
): Record<string, unknown> {
  // No fixed assistant: every inbound call asks this app's webhook (assistant-request) which agent answers,
  // so the wallet is checked and the call length capped before it is answered. `opts.assistantId` is the
  // agent that answers (kept in this app's records, not on the number).
  const common = { assistantId: null, server: opts.server, name: opts.name.slice(0, 40) };
  switch (input.provider) {
    case "twilio":
      return { provider: "twilio", number: input.number, twilioAccountSid: input.twilioAccountSid, twilioAuthToken: input.twilioAuthToken, smsEnabled: false, ...common };
    case "vonage":
    case "telnyx":
      return { provider: input.provider, number: input.number, credentialId: need(opts.credentialId), ...common };
    case "sip":
      return { provider: "byo-phone-number", number: input.number, credentialId: need(opts.credentialId), numberE164CheckEnabled: input.number.startsWith("+"), ...common };
    case "vapi":
      return { provider: "vapi", numberDesiredAreaCode: input.areaCode, ...common };
  }
}

const need = (id: string | null) => {
  if (!id) throw new NumberSetupError("The carrier credential was not created.");
  return id;
};

/** What is kept encrypted on the PhoneNumber row so "Retry" can re-run the setup. Never shown again. */
export function secretConfig(input: AddNumberInput): Record<string, unknown> {
  return { ...input };
}

/** The display number before Vapi has assigned one (free Vapi number). */
export const displayNumber = (input: AddNumberInput) => (input.provider === "vapi" ? null : input.number);

/** Vapi messages can be long; keep the useful part and never more than 300 characters. */
export const shortError = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 300);

/** Add or remove one id in a comma-separated list (Agent.vapiPhoneNumbers). */
export function withId(list: string | null | undefined, id: string, add: boolean): string | null {
  const ids = (list ?? "").split(/[\s,]+/).map((x) => x.trim()).filter(Boolean).filter((x) => x !== id);
  if (add) ids.push(id);
  const out = ids.join(",");
  if (out.length > 400) throw new NumberSetupError("This agent has the maximum number of phone numbers. Move one to another agent first.");
  return out.length ? out : null;
}
