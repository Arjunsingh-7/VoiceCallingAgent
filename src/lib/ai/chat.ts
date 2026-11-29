import "server-only";
import { LlmError, scrub } from "./llm";

/**
 * Short conversational replies from a FREE-tier LLM (website demo bot). Plain fetch, hard deadline, small
 * answers, and errors that never contain a key or a provider's raw message. Providers are tried in order
 * (Gemini → Groq → OpenRouter free model); the caller falls back to the built-in FAQ bot when all fail.
 */

export type ChatRole = "user" | "assistant";
export type ChatMessage = { role: ChatRole; content: string };
export type ChatProviderId = "google" | "groq" | "openrouter";
export type ChatProvider = { provider: ChatProviderId; key: string; model: string };

export type ChatKeys = { geminiKey?: string | null; groqKey?: string | null; openrouterKey?: string | null };

/** Free-tier friendly defaults; override per deployment without code changes. */
export const DEMO_MODELS: Record<ChatProviderId, string> = {
  google: process.env.DEMO_GEMINI_MODEL?.trim() || "gemini-2.5-flash",
  groq: process.env.DEMO_GROQ_MODEL?.trim() || "llama-3.3-70b-versatile",
  openrouter: process.env.DEMO_OPENROUTER_MODEL?.trim() || "meta-llama/llama-3.3-70b-instruct:free",
};

/** The providers that have a key, in the order they are tried. */
export function chatProviders(keys: ChatKeys, models: Record<ChatProviderId, string> = DEMO_MODELS): ChatProvider[] {
  const out: ChatProvider[] = [];
  const add = (provider: ChatProviderId, key: string | null | undefined) => {
    const k = key?.trim();
    if (k) out.push({ provider, key: k, model: models[provider] });
  };
  add("google", keys.geminiKey);
  add("groq", keys.groqKey);
  add("openrouter", keys.openrouterKey);
  return out;
}

export type ChatInput = {
  system: string;
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

async function post(f: typeof fetch, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number, key: string): Promise<unknown> {
  let res: Response;
  try {
    res = await f(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  } catch {
    throw new LlmError("The AI did not answer in time.");
  }
  const text = await res.text();
  if (!res.ok) throw new LlmError(`AI error ${res.status}: ${scrub(text, key).slice(0, 120)}`, res.status);
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    throw new LlmError("The AI returned an unreadable answer.");
  }
}

/** One reply from one provider. Throws LlmError on any failure or an empty answer. */
export async function completeChat(p: ChatProvider, input: ChatInput): Promise<string> {
  const f = input.fetchImpl ?? fetch;
  const timeout = input.timeoutMs ?? 8000;
  const maxTokens = input.maxTokens ?? 220;
  const temperature = input.temperature ?? 0.5;
  let text: string | undefined;

  if (p.provider === "google") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:generateContent`;
    const body = (await post(f, url, { "x-goog-api-key": p.key }, {
      systemInstruction: { parts: [{ text: input.system }] },
      contents: input.messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: {
        maxOutputTokens: maxTokens,
        temperature,
        // Short spoken replies: no hidden "thinking" tokens (they would eat the small output budget and add delay).
        ...(/2\.5-flash/.test(p.model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    }, timeout, p.key)) as { candidates?: { content?: { parts?: { text?: string }[] } }[] } | null;
    text = body?.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("");
  } else {
    const base = p.provider === "groq" ? "https://api.groq.com/openai/v1" : "https://openrouter.ai/api/v1";
    const body = (await post(f, `${base}/chat/completions`, { Authorization: `Bearer ${p.key}` }, {
      model: p.model,
      max_tokens: maxTokens,
      temperature,
      messages: [{ role: "system", content: input.system }, ...input.messages],
    }, timeout, p.key)) as { choices?: { message?: { content?: string } }[] } | null;
    text = body?.choices?.[0]?.message?.content;
  }
  const out = text?.trim();
  if (!out) throw new LlmError("The AI returned an empty answer.");
  return out;
}

/**
 * Try each provider within one overall deadline; the first good answer wins. null = nobody answered
 * (no keys, rate limits, outage) — the caller then uses its own fallback.
 */
export async function chatWithFallback(providers: ChatProvider[], input: ChatInput & { deadlineMs?: number }): Promise<{ text: string; provider: ChatProviderId } | null> {
  const end = Date.now() + (input.deadlineMs ?? 9500);
  for (const p of providers) {
    const left = end - Date.now();
    if (left < 1500) break;
    try {
      const text = await completeChat(p, { ...input, timeoutMs: Math.min(left, input.timeoutMs ?? 7000) });
      return { text, provider: p.provider };
    } catch (e) {
      console.warn("[demo chat]", p.provider, e instanceof Error ? scrub(e.message, p.key) : "error");
    }
  }
  return null;
}
