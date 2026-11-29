import "server-only";
import { LLM_PROVIDERS, type LlmProviderId } from "./providers";

/**
 * One JSON answer from any supported AI provider, with the workspace's own key. Plain fetch (no SDKs), a
 * hard timeout, and errors that never contain the key. Used for post-call analysis.
 *
 * - OpenAI: strict JSON schema (`response_format: json_schema`).
 * - Groq, OpenRouter, DeepSeek: OpenAI-compatible chat completions with `json_object`; the schema is in the prompt.
 * - Anthropic: Messages API with `output_config.format` (JSON schema) and server-side refusal fallback.
 * - Google Gemini: generateContent with `responseMimeType: application/json`; the schema is in the prompt.
 */

export class LlmError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
  }
}

type JsonSchema = Record<string, unknown>;

export type CompleteJsonInput = {
  provider: LlmProviderId;
  apiKey: string;
  model?: string;
  system: string;
  user: string;
  /** JSON schema of the answer (strict where the provider supports it). */
  schema: JsonSchema;
  schemaName?: string;
  timeoutMs?: number;
  /** For tests only. */
  fetchImpl?: typeof fetch;
};

const OPENAI_COMPATIBLE: Partial<Record<LlmProviderId, string>> = {
  openai: "https://api.openai.com/v1",
  groq: "https://api.groq.com/openai/v1",
  openrouter: "https://openrouter.ai/api/v1",
  "deep-seek": "https://api.deepseek.com",
};

const ANTHROPIC_VERSION = "2026-10-21";

/** Removes anything that looks like a key from provider error text before it is shown or logged. */
export function scrub(text: string, apiKey?: string): string {
  let t = text.slice(0, 300);
  if (apiKey && apiKey.length >= 8) t = t.split(apiKey).join("[key]");
  return t.replace(/\b(sk-[A-Za-z0-9_-]{8,}|sk_[A-Za-z0-9_-]{8,}|gsk_[A-Za-z0-9]{8,}|AIza[0-9A-Za-z_-]{20,}|KEY[0-9A-Za-z_-]{16,})\b/g, "[key]");
}

async function send(f: typeof fetch, url: string, init: RequestInit, timeoutMs: number, apiKey: string): Promise<unknown> {
  let res: Response;
  try {
    res = await f(url, { ...init, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  } catch (e) {
    const timedOut = e instanceof Error && /timeout|abort/i.test(`${e.name} ${e.message}`);
    throw new LlmError(timedOut ? "The AI provider did not answer in time." : "Could not reach the AI provider.");
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const msg = errorMessage(body) ?? text;
    if (res.status === 401 || res.status === 403) throw new LlmError("The provider refused the API key.", res.status);
    if (res.status === 429) throw new LlmError("Rate limit or credit limit reached at the provider.", res.status);
    throw new LlmError(`Provider error ${res.status}: ${scrub(msg, apiKey)}`, res.status);
  }
  return body;
}

function errorMessage(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const e = (body as { error?: unknown }).error;
  if (typeof e === "string") return e;
  if (e && typeof e === "object" && typeof (e as { message?: unknown }).message === "string") return (e as { message: string }).message;
  const m = (body as { message?: unknown }).message;
  return typeof m === "string" ? m : null;
}

function parseJson(content: string | null | undefined): Record<string, unknown> {
  if (!content) throw new LlmError("The provider returned an empty answer.");
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const v = JSON.parse(trimmed);
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw new LlmError("The provider's answer was not valid JSON.");
}

const schemaNote = (schema: JsonSchema) =>
  `\n\nReply with ONE JSON object only (no prose, no code fences) that matches this JSON schema:\n${JSON.stringify(schema)}`;

export async function completeJson(input: CompleteJsonInput): Promise<Record<string, unknown>> {
  const f = input.fetchImpl ?? fetch;
  const p = LLM_PROVIDERS[input.provider];
  if (!p) throw new LlmError("Unknown AI provider.");
  const key = input.apiKey.trim();
  if (!key) throw new LlmError("No API key saved for this provider.");
  const model = input.model || p.analysisModel;
  const timeout = input.timeoutMs ?? 60_000;

  if (input.provider === "anthropic") {
    const body = (await send(f, "https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": ANTHROPIC_VERSION,
        "anthropic-beta": "server-side-fallback-2026-07-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 16_000,
        system: input.system,
        messages: [{ role: "user", content: input.user }],
        // Extraction is simple work: low effort keeps it quick; the schema guarantees valid JSON.
        output_config: { effort: "low", format: { type: "json_schema", schema: input.schema } },
        fallbacks: "default",
      }),
    }, timeout, key)) as { stop_reason?: string; content?: { type: string; text?: string }[] } | null;
    if (body?.stop_reason === "refusal") throw new LlmError("The provider declined to analyse this call.");
    const text = body?.content?.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
    return parseJson(text);
  }

  if (input.provider === "google") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const body = (await send(f, url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: input.system }] },
        contents: [{ role: "user", parts: [{ text: input.user + schemaNote(input.schema) }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0 },
      }),
    }, timeout, key)) as { candidates?: { content?: { parts?: { text?: string }[] } }[] } | null;
    const text = body?.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("");
    return parseJson(text);
  }

  const base = OPENAI_COMPATIBLE[input.provider];
  if (!base) throw new LlmError("Unknown AI provider.");
  const strict = input.provider === "openai";
  const body = (await send(f, `${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: strict ? { type: "json_schema", json_schema: { name: input.schemaName ?? "answer", strict: true, schema: input.schema } } : { type: "json_object" },
      messages: [
        { role: "system", content: strict ? input.system : input.system + schemaNote(input.schema) },
        { role: "user", content: input.user },
      ],
    }),
  }, timeout, key)) as { choices?: { message?: { content?: string } }[] } | null;
  return parseJson(body?.choices?.[0]?.message?.content);
}
