import "server-only";
import { scrub } from "./llm";

/**
 * "Test" buttons on the Connections page: one cheap, read-only request per provider (list models, account
 * or balance). Sarvam has no read-only endpoint, so its test speaks one short word (a fraction of a paisa).
 * Results never include the key.
 */

export type TestResult = { ok: boolean; message: string };

type Creds = Record<string, string | null | undefined>;

const VAPI_BASE = process.env.VAPI_API_BASE?.trim() || "https://api.vapi.ai";

async function probe(url: string, init: RequestInit, secrets: (string | null | undefined)[], okMessage: string): Promise<TestResult> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  } catch (e) {
    const timedOut = e instanceof Error && /timeout|abort/i.test(`${e.name} ${e.message}`);
    return { ok: false, message: timedOut ? "No answer within 15 seconds." : "Could not reach the provider." };
  }
  if (res.ok) return { ok: true, message: okMessage };
  if (res.status === 401 || res.status === 403) return { ok: false, message: "The provider refused this key. Check it and save it again." };
  if (res.status === 402) return { ok: false, message: "The key works, but the account has no credit left." };
  if (res.status === 429) return { ok: false, message: "The key works, but the provider's rate limit was hit. Try again in a minute." };
  let text = await res.text().catch(() => "");
  for (const s of secrets) if (s && s.length >= 6) text = text.split(s).join("[key]");
  return { ok: false, message: `Provider answered ${res.status}: ${scrub(text) || "error"}` };
}

const basic = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;

/** Runs the test for one connection id with the decrypted credentials. */
export async function testConnection(id: string, c: Creds): Promise<TestResult> {
  const need = (...k: string[]) => k.every((x) => c[x]?.trim());
  switch (id) {
    case "vapi":
      if (!need("vapiApiKey")) return { ok: false, message: "Save the private API key first." };
      return probe(`${VAPI_BASE}/assistant?limit=1`, { headers: { Authorization: `Bearer ${c.vapiApiKey}` } }, [c.vapiApiKey], "Vapi accepted the private key.");
    case "twilio":
      if (!need("twilioAccountSid", "twilioAuthToken")) return { ok: false, message: "Save the Account SID and auth token first." };
      return probe(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(c.twilioAccountSid!)}.json`, { headers: { Authorization: basic(c.twilioAccountSid!, c.twilioAuthToken!) } }, [c.twilioAuthToken], "Twilio accepted the account details.");
    case "vonage":
      if (!need("vonageApiKey", "vonageApiSecret")) return { ok: false, message: "Save the API key and secret first." };
      return probe("https://rest.nexmo.com/account/get-balance", { headers: { Authorization: basic(c.vonageApiKey!, c.vonageApiSecret!) } }, [c.vonageApiSecret], "Vonage accepted the key and secret.");
    case "telnyx":
      if (!need("telnyxKey")) return { ok: false, message: "Save the API key first." };
      return probe("https://api.telnyx.com/v2/balance", { headers: { Authorization: `Bearer ${c.telnyxKey}` } }, [c.telnyxKey], "Telnyx accepted the key.");
    case "openai":
      if (!need("openaiKey")) return { ok: false, message: "Save the API key first." };
      return probe("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${c.openaiKey}` } }, [c.openaiKey], "OpenAI accepted the key.");
    case "anthropic":
      if (!need("anthropicKey")) return { ok: false, message: "Save the API key first." };
      return probe("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": c.anthropicKey!, "anthropic-version": "2026-10-21" } }, [c.anthropicKey], "Anthropic accepted the key.");
    case "google":
      if (!need("googleKey")) return { ok: false, message: "Save the API key first." };
      return probe("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": c.googleKey! } }, [c.googleKey], "Google AI Studio accepted the key.");
    case "groq":
      if (!need("groqKey")) return { ok: false, message: "Save the API key first." };
      return probe("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${c.groqKey}` } }, [c.groqKey], "Groq accepted the key.");
    case "openrouter":
      if (!need("openrouterKey")) return { ok: false, message: "Save the API key first." };
      return probe("https://openrouter.ai/api/v1/key", { headers: { Authorization: `Bearer ${c.openrouterKey}` } }, [c.openrouterKey], "OpenRouter accepted the key.");
    case "deep-seek":
      if (!need("deep-seekKey")) return { ok: false, message: "Save the API key first." };
      return probe("https://api.deepseek.com/models", { headers: { Authorization: `Bearer ${c["deep-seekKey"]}` } }, [c["deep-seekKey"]], "DeepSeek accepted the key.");
    case "elevenlabs":
      if (!need("elevenlabsKey")) return { ok: false, message: "Save the API key first." };
      return probe("https://api.elevenlabs.io/v1/models", { headers: { "xi-api-key": c.elevenlabsKey! } }, [c.elevenlabsKey], "ElevenLabs accepted the key.");
    case "cartesia":
      if (!need("cartesiaKey")) return { ok: false, message: "Save the API key first." };
      return probe("https://api.cartesia.ai/voices?limit=1", { headers: { "X-API-Key": c.cartesiaKey!, "Cartesia-Version": "2025-04-16" } }, [c.cartesiaKey], "Cartesia accepted the key.");
    case "deepgram":
      if (!need("deepgramKey")) return { ok: false, message: "Save the API key first." };
      return probe("https://api.deepgram.com/v1/projects", { headers: { Authorization: `Token ${c.deepgramKey}` } }, [c.deepgramKey], "Deepgram accepted the key.");
    case "sarvam":
      if (!need("sarvamKey")) return { ok: false, message: "Save the API subscription key first." };
      return probe("https://api.sarvam.ai/text-to-speech", {
        method: "POST",
        headers: { "api-subscription-key": c.sarvamKey!, "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Hi", language_code: "en-IN", model: "bulbul:v3", speaker: "shubh" }),
      }, [c.sarvamKey], "Sarvam accepted the key (spoke one test word).");
    default:
      return { ok: false, message: "No test is available for this provider." };
  }
}

/** Sarvam text-to-speech for Voice Studio samples: returns a WAV as base64 (or an error message). */
export async function sarvamSpeak(key: string, input: { text: string; speaker: string; model: string; language: string }): Promise<{ wav?: string; error?: string }> {
  let res: Response;
  try {
    res = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: { "api-subscription-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        text: input.text.slice(0, 500),
        language_code: input.language,
        model: input.model,
        speaker: input.speaker,
        speech_sample_rate: 22050,
      }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch {
    return { error: "Could not reach Sarvam." };
  }
  if (res.status === 401 || res.status === 403) return { error: "Sarvam refused the key saved in Connections." };
  if (!res.ok) return { error: `Sarvam answered ${res.status}: ${scrub(await res.text().catch(() => ""), key) || "error"}` };
  const body = (await res.json().catch(() => null)) as { audios?: string[] } | null;
  const wav = body?.audios?.[0];
  return wav ? { wav } : { error: "Sarvam returned no audio." };
}
