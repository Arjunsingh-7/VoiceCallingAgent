import { describe, expect, it } from "vitest";
import { buildModel, buildSystemPrompt, buildVoice, type AgentSettings } from "../src/lib/agent-config";
import { CONNECTIONS, LLM_PROVIDERS, LLM_PROVIDER_IDS, resolveLlm, validLlmModel } from "../src/lib/ai/providers";
import { LlmError, completeJson, scrub } from "../src/lib/ai/llm";
import { normalizeLlmResult } from "../src/lib/intel/analyze";

const base: AgentSettings = {
  businessName: "BrightPath Academy", agentName: "Diya", agentInstructions: null, language: "multi",
  voiceProvider: "vapi", voiceId: "Naina", voiceModel: null, voiceSpeed: 1, llmModel: "gpt-4.1-mini",
  timezone: "Asia/Kolkata", followUpHours: 24, transferNumber: null,
};

describe("provider catalogue", () => {
  it("covers OpenAI, Claude, Gemini, Groq, OpenRouter and DeepSeek with Vapi provider strings", () => {
    expect(LLM_PROVIDER_IDS.sort()).toEqual(["anthropic", "deep-seek", "google", "groq", "openai", "openrouter"]);
    expect(LLM_PROVIDERS.google.vapiProvider).toBe("google");
    expect(LLM_PROVIDERS["deep-seek"].vapiProvider).toBe("deep-seek");
    for (const id of LLM_PROVIDER_IDS) {
      const p = LLM_PROVIDERS[id];
      expect(p.models.some((m) => m.id === p.defaultModel)).toBe(true);
      expect(p.keyUrl).toMatch(/^https:\/\//);
    }
  });
  it("lists every connection with unique ids and https sign-up links", () => {
    const ids = CONNECTIONS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(["vapi", "twilio", "vonage", "telnyx", "openai", "anthropic", "google", "groq", "elevenlabs", "sarvam", "deepgram", "cartesia"]));
    for (const c of CONNECTIONS) expect(c.signupUrl).toMatch(/^https:\/\//);
  });
  it("validates models per provider and falls back safely", () => {
    expect(validLlmModel("anthropic", "claude-haiku-5-5")).toBe(true);
    expect(validLlmModel("anthropic", "gpt-4.1")).toBe(false);
    expect(validLlmModel("openrouter", "meta-llama/llama-3.3-70b-instruct:free")).toBe(true);
    expect(validLlmModel("openrouter", "bad model id")).toBe(false);
    expect(resolveLlm("google", "gemini-2.5-flash")).toEqual({ provider: "google", model: "gemini-2.5-flash", vapiProvider: "google" });
    expect(resolveLlm(null, "gpt-4o-mini").provider).toBe("openai");
    expect(resolveLlm("nonsense", "x")).toEqual({ provider: "openai", model: "gpt-4.1-mini", vapiProvider: "openai" });
  });
});

describe("assistant model + voice", () => {
  it("builds the Vapi model block for the agent's provider", () => {
    const m = buildModel({ ...base, llmProvider: "anthropic", llmModel: "claude-sonnet-5" }, "SYSTEM", { toolIds: ["t1"] });
    expect(m).toMatchObject({ provider: "anthropic", model: "claude-sonnet-5", toolIds: ["t1"] });
    expect(m).not.toHaveProperty("temperature");
    expect((m.messages as { content: string }[])[0].content).toBe("SYSTEM");
    expect(buildModel({ ...base, llmProvider: "groq", llmModel: "openai/gpt-oss-20b" }, "S")).toMatchObject({ provider: "groq", temperature: 0.5 });
    expect(buildModel(base, "S")).toMatchObject({ provider: "openai", model: "gpt-4.1-mini" });
  });
  it("routes Sarvam voices through this app's custom-voice endpoint, only with the server context", () => {
    const s = { ...base, voiceProvider: "sarvam", voiceId: "priya", voiceModel: "bulbul:v3", voiceSpeed: 1.1 };
    const v = buildVoice(s, { sarvam: { url: "https://app.example.com/api/voice/sarvam/PUBKEY", secret: "s3cret-s3cret-s3cret-s3cret" } }) as { provider: string; server: { url: string; headers: Record<string, string>; timeoutSeconds: number } };
    expect(v.provider).toBe("custom-voice");
    const url = new URL(v.server.url);
    expect(url.pathname).toBe("/api/voice/sarvam/PUBKEY");
    expect(Object.fromEntries(url.searchParams)).toEqual({ speaker: "priya", model: "bulbul:v3", lang: "hi-IN", pace: "1.1" });
    expect(v.server.headers.Authorization).toBe("Bearer s3cret-s3cret-s3cret-s3cret");
    expect(v.server.timeoutSeconds).toBe(30);
    // Browser-built assistants never get the secret: they fall back to the default natural voice.
    expect(buildVoice(s)).toMatchObject({ provider: "vapi", voiceId: "Naina" });
    // Unknown speakers / models are replaced by the defaults.
    const w = buildVoice({ ...s, voiceId: "zz", voiceModel: null, language: "en" }, { sarvam: { url: "https://x/api/voice/sarvam/K", secret: "y".repeat(30) } }) as { server: { url: string } };
    expect(new URL(w.server.url).searchParams.get("speaker")).toBe("shubh");
    expect(new URL(w.server.url).searchParams.get("lang")).toBe("en-IN");
  });
  it("custom industry agents use their own role, goals and booking name", () => {
    const p = buildSystemPrompt({ ...base, customRole: "the admissions counsellor of BrightPath Academy", customGoals: "- Explain the courses\n2. Book a counselling session\n\n", customBooking: "Counselling session" }, "custom");
    expect(p).toContain("You are Diya, the admissions counsellor of BrightPath Academy");
    expect(p).toContain("1. Explain the courses\n2. Book a counselling session");
    expect(p).toContain("To book a counselling session");
    // Other industries ignore the custom fields.
    expect(buildSystemPrompt({ ...base, customRole: "SHOULD NOT APPEAR" }, "real_estate")).not.toContain("SHOULD NOT APPEAR");
  });
});

describe("completeJson", () => {
  const schema = { type: "object", additionalProperties: false, required: ["a"], properties: { a: { type: "string" } } };
  const capture = (response: unknown, status = 200) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(response), { status, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;
    return { f, calls };
  };

  it("OpenAI: strict JSON schema, bearer key", async () => {
    const { f, calls } = capture({ choices: [{ message: { content: '{"a":"x"}' } }] });
    expect(await completeJson({ provider: "openai", apiKey: "sk-test-123456789", system: "S", user: "U", schema, fetchImpl: f })).toEqual({ a: "x" });
    expect(calls[0].url).toBe("https://api.openai.com/v1/chat/completions");
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.response_format.type).toBe("json_schema");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer sk-test-123456789");
  });
  it("Groq / DeepSeek: OpenAI-compatible with json_object and the schema in the prompt", async () => {
    const { f, calls } = capture({ choices: [{ message: { content: '```json\n{"a":"y"}\n```' } }] });
    expect(await completeJson({ provider: "groq", apiKey: "gsk_testtesttest", system: "S", user: "U", schema, fetchImpl: f })).toEqual({ a: "y" });
    expect(calls[0].url).toBe("https://api.groq.com/openai/v1/chat/completions");
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages[0].content).toContain("JSON schema");
  });
  it("Anthropic: Messages API with x-api-key, version header and structured output", async () => {
    const { f, calls } = capture({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: '{"a":"z"}' }] });
    expect(await completeJson({ provider: "anthropic", apiKey: "sk-ant-test-1234", system: "S", user: "U", schema, fetchImpl: f })).toEqual({ a: "z" });
    expect(calls[0].url).toBe("https://api.anthropic.com/v1/messages");
    const h = calls[0].init.headers as Record<string, string>;
    expect(h["x-api-key"]).toBe("sk-ant-test-1234");
    expect(h["anthropic-version"]).toBeTruthy();
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.output_config.format).toEqual({ type: "json_schema", schema });
    expect(body).not.toHaveProperty("temperature");
  });
  it("Anthropic refusal → error, not a fake answer", async () => {
    const { f } = capture({ stop_reason: "refusal", content: [] });
    await expect(completeJson({ provider: "anthropic", apiKey: "sk-ant-test-1234", system: "S", user: "U", schema, fetchImpl: f })).rejects.toBeInstanceOf(LlmError);
  });
  it("Gemini: generateContent with the key in a header, never in the URL", async () => {
    const { f, calls } = capture({ candidates: [{ content: { parts: [{ text: '{"a":"g"}' }] } }] });
    expect(await completeJson({ provider: "google", apiKey: "AIzaTESTTESTTESTTESTTEST", system: "S", user: "U", schema, fetchImpl: f })).toEqual({ a: "g" });
    expect(calls[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    expect(calls[0].url).not.toContain("AIza");
    expect((calls[0].init.headers as Record<string, string>)["x-goog-api-key"]).toBe("AIzaTESTTESTTESTTESTTEST");
  });
  it("errors never contain the key", async () => {
    const key = "sk-secret-abcdefghijkl";
    const { f } = capture({ error: { message: `Incorrect API key provided: ${key}` } }, 400);
    const err = await completeJson({ provider: "openai", apiKey: key, system: "S", user: "U", schema, fetchImpl: f }).catch((e) => e as Error);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.message).not.toContain(key);
    const { f: f401 } = capture({ error: { message: key } }, 401);
    const e401 = await completeJson({ provider: "deep-seek", apiKey: key, system: "S", user: "U", schema, fetchImpl: f401 }).catch((e) => e as Error);
    expect(e401.message).toBe("The provider refused the API key.");
    expect(scrub("token sk-abcdefghijklmnop leaked")).toBe("token [key] leaked");
  });
  it("rejects non-JSON answers", async () => {
    const { f } = capture({ choices: [{ message: { content: "Sure! Here you go." } }] });
    await expect(completeJson({ provider: "openai", apiKey: "sk-test-123456789", system: "S", user: "U", schema, fetchImpl: f })).rejects.toThrow(/not valid JSON/);
  });
});

describe("loose provider answers", () => {
  it("keeps only well-formed values", () => {
    const r = normalizeLlmResult({ answers: [{ field_key: "course", value: "NEET", evidence_quote: "NEET ke liye" }, { field_key: "", value: "x" }, "junk"], interest_level: "very high", objections: ["price", 3], callback_requested: "yes" });
    expect(r.answers).toEqual([{ field_key: "course", value: "NEET", evidence_quote: "NEET ke liye" }]);
    expect(r.interest_level).toBe("none");
    expect(r.objections).toEqual(["price"]);
    expect(r.callback_requested).toBe(false);
    expect(r.summary).toBe("");
  });
});
