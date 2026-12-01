/**
 * White-label rules. Customers never see which voice platform, telephony carrier or AI model runs their
 * calls: the platform owner assigns those from the backend. Pure helpers (unit-tested).
 */
import { VAPI_VOICES, VOICE_PRESETS } from "./agent-config";

/** Provider, carrier and model names that must not reach a customer's screen. */
export const PROVIDER_WORDS =
  /\b(vapi|twilio|dograh|raya|getraya|daily\.co|vonage|telnyx|plivo|exotel|knowlarity|smartflo|openai|gpt[-\w.]*|chatgpt|anthropic|claude|gemini|google ai|groq|openrouter|deepseek|elevenlabs|eleven ?labs|11labs|cartesia|deepgram|sarvam|bulbul|azure)\b/i;

export const mentionsProvider = (text: string | null | undefined) => Boolean(text && PROVIDER_WORDS.test(text));

/** A message safe to show a customer: the original when it names no provider, else the generic fallback. */
export function customerMessage(text: string | null | undefined, fallback = "The voice service could not complete this right now. Please try again in a minute or contact support."): string {
  if (!text) return fallback;
  return mentionsProvider(text) ? fallback : text;
}

export type CuratedVoice = { value: string; name: string; description: string; group: "natural" | "standard" };

/** Strip the trailing " (recommended)" etc. and split "Naina · Indian English + Hindi · female". */
function split(label: string) {
  const [name, ...rest] = label.replace(/\s*\(recommended\)\s*$/i, "").split(" · ");
  return { name: name.trim(), description: rest.join(" · ") };
}

/**
 * The voices a customer can choose, by friendly name only. `value` is "provider:voiceId" and is resolved on
 * the server; the provider part is never shown.
 */
export const CURATED_VOICES: CuratedVoice[] = [
  ...VAPI_VOICES.map((v) => ({ value: `vapi:${v.id}`, ...split(v.label), group: "natural" as const })),
  ...VOICE_PRESETS.map((v) => ({ value: `azure:${v.id}`, ...split(v.label), group: "standard" as const })),
];

/** "provider:voiceId" from the curated list, or null when it is not one a customer may pick. */
export function curatedVoice(value: string | null | undefined): { provider: string; voiceId: string } | null {
  const v = CURATED_VOICES.find((c) => c.value === value);
  if (!v) return null;
  const i = v.value.indexOf(":");
  return { provider: v.value.slice(0, i), voiceId: v.value.slice(i + 1) };
}

/** The friendly name of an agent's voice for a customer ("Custom voice" when the admin set a special one). */
export function voiceDisplayName(provider: string, voiceId: string): string {
  return CURATED_VOICES.find((c) => c.value === `${provider}:${voiceId}`)?.name ?? "Custom voice (set by support)";
}

/** What a customer sees after "Activate agent": the provider-free lines of the sync log, or a short summary. */
export function customerSyncLog(log: string[]): string[] {
  const safe = log.filter((l) => !mentionsProvider(l)).map((l) => l.replace(/, voice [^)]+\)/, ")").replace(/assistant "[^"]*" /, "agent "));
  return safe.length ? safe : ["Your agent is live with its latest voice, script and knowledge."];
}

const ENDED: Record<string, string> = {
  "customer-ended-call": "Caller hung up",
  "assistant-ended-call": "Agent ended the call",
  "assistant-said-end-call-phrase": "Agent ended the call",
  "assistant-forwarded-call": "Transferred to a person",
  "silence-timed-out": "Ended after silence",
  "exceeded-max-duration": "Time limit reached",
  "customer-busy": "Line busy",
  "customer-did-not-answer": "No answer",
  "customer-did-not-give-microphone-permission": "Microphone not allowed",
  voicemail: "Voicemail",
  "no-end-report": "Call status not received",
  "manually-canceled": "Cancelled",
};

/** Why a call ended, in plain words and without provider names (provider error codes become "Technical issue"). */
export function friendlyEndedReason(reason: string | null | undefined): string | null {
  if (!reason) return null;
  const r = reason.trim();
  if (ENDED[r]) return ENDED[r];
  if (mentionsProvider(r) || /pipeline|error|fault|failed|invalid|credential|unauthori[sz]ed/i.test(r)) return "Technical issue";
  const words = r.replace(/[-_]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
