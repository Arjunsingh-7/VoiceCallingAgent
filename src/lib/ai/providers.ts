/**
 * Catalogue of every outside service a workspace can plug in with just an API key: AI models (the agent's
 * "brain" on calls and this app's post-call analysis), voices / speech, telephony and voice platforms.
 * Pure data — safe to import in client components (no keys, no server code).
 *
 * Model names are the strings Vapi accepts in `assistant.model` (Vapi docs, Nov 2026). For Gemini the Vapi
 * provider string is "google"; for DeepSeek it is "deep-seek". `analysisModel` is the model this app calls
 * directly (the provider's own API) for post-call analysis.
 */

export type LlmProviderId = "openai" | "anthropic" | "google" | "groq" | "openrouter" | "deep-seek";

/** Settings columns that hold an encrypted key (write-only in the UI). */
export type SecretColumn =
  | "vapiApiKeyEnc" | "dograhApiKeyEnc" | "rayaApiKeyEnc" | "twilioAuthTokenEnc"
  | "openaiKeyEnc" | "anthropicKeyEnc" | "geminiKeyEnc" | "groqKeyEnc" | "openrouterKeyEnc" | "deepseekKeyEnc"
  | "elevenlabsKeyEnc" | "deepgramKeyEnc" | "cartesiaKeyEnc" | "sarvamKeyEnc"
  | "vonageApiSecretEnc" | "telnyxKeyEnc";
/** Settings columns that hold a non-secret id shown in the form (account SID, public key …). */
export type PlainColumn = "vapiPublicKey" | "twilioAccountSid" | "vonageApiKey";

export type ModelOption = { id: string; label: string };

export type LlmProvider = {
  id: LlmProviderId;
  label: string;
  /** Short line for the picker. */
  blurb: string;
  /** Vapi's `model.provider` value. */
  vapiProvider: string;
  models: ModelOption[];
  /** First choice for phone calls (fast replies matter more than depth on a call). */
  defaultModel: string;
  /** Model used for this app's own post-call analysis with the workspace's key. */
  analysisModel: string;
  /** OpenRouter accepts any model id from its catalogue. */
  anyModel?: boolean;
  free: string;
  paid: string;
  keyUrl: string;
  keyColumn: SecretColumn;
  /** Vapi credential provider string (bring-your-own key inside Vapi). */
  vapiCredential: string;
  keyHint: string;
};

export const LLM_PROVIDERS: Record<LlmProviderId, LlmProvider> = {
  openai: {
    id: "openai",
    label: "OpenAI (GPT)",
    blurb: "Default. Reliable tool use on calls.",
    vapiProvider: "openai",
    models: [
      { id: "gpt-4.1-mini", label: "gpt-4.1-mini · fast, low cost (recommended)" },
      { id: "gpt-4.1", label: "gpt-4.1 · smarter, a little slower" },
      { id: "gpt-4o-mini", label: "gpt-4o-mini · lowest cost" },
      { id: "gpt-4o", label: "gpt-4o" },
      { id: "gpt-5.4-mini", label: "gpt-5.4-mini" },
      { id: "gpt-5.4", label: "gpt-5.4" },
      { id: "gpt-5.5", label: "gpt-5.5" },
      { id: "gpt-5.2", label: "gpt-5.2" },
      { id: "gpt-5", label: "gpt-5" },
      { id: "gpt-5.6-luna", label: "gpt-5.6-luna" },
      { id: "gpt-5.6-terra", label: "gpt-5.6-terra" },
      { id: "gpt-5.6-sol", label: "gpt-5.6-sol" },
      { id: "gpt-6-luna", label: "gpt-6-luna" },
      { id: "gpt-6.1-terra", label: "gpt-6.1-terra" },
      { id: "o3", label: "o3 · reasoning (slow on calls)" },
    ],
    defaultModel: "gpt-4.1-mini",
    analysisModel: "gpt-4.1-mini",
    free: "No free tier for the API (new accounts sometimes get trial credit). Calls work without your key on Vapi's credit.",
    paid: "Pay as you go, billed by OpenAI.",
    keyUrl: "https://platform.openai.com/api-keys",
    keyColumn: "openaiKeyEnc",
    vapiCredential: "openai",
    keyHint: "sk-…",
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic (Claude)",
    blurb: "Natural, careful conversation.",
    vapiProvider: "anthropic",
    models: [
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 · fastest replies on calls" },
      { id: "claude-sonnet-5", label: "Claude Sonnet 5" },
      { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
      { id: "claude-opus-4-6", label: "Claude Opus 4.6 · most capable (slower on calls)" },
      { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5" },
      { id: "claude-sonnet-4-5-20250929", label: "Claude Sonnet 4.5" },
      { id: "claude-opus-4-5-20251101", label: "Claude Opus 4.5" },
    ],
    defaultModel: "claude-haiku-5-5",
    analysisModel: "claude-opus-5-5",
    free: "No free tier (new accounts may get a small trial credit).",
    paid: "Pay as you go, billed by Anthropic.",
    keyUrl: "https://platform.claude.com/settings/keys",
    keyColumn: "anthropicKeyEnc",
    vapiCredential: "anthropic",
    keyHint: "sk-ant-…",
  },
  google: {
    id: "google",
    label: "Google Gemini",
    blurb: "Fast, strong in Hindi. Free tier.",
    vapiProvider: "google",
    models: [
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash · fast (recommended)" },
      { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite · lowest cost" },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro · smarter, slower" },
      { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite" },
      { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash" },
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash" },
      { id: "gemini-3-flash-preview", label: "Gemini 3 Flash (preview)" },
    ],
    defaultModel: "gemini-2.5-flash",
    analysisModel: "gemini-2.5-flash",
    free: "Free tier in Google AI Studio (rate-limited; Google may use free-tier data to improve its products).",
    paid: "Pay as you go after enabling billing in Google Cloud.",
    keyUrl: "https://aistudio.google.com/apikey",
    keyColumn: "geminiKeyEnc",
    vapiCredential: "google",
    keyHint: "AIza…",
  },
  groq: {
    id: "groq",
    label: "Groq",
    blurb: "Very fast open models. Free tier.",
    vapiProvider: "groq",
    models: [
      { id: "openai/gpt-oss-20b", label: "gpt-oss-20b · fastest" },
      { id: "openai/gpt-oss-120b", label: "gpt-oss-120b · smarter" },
    ],
    defaultModel: "openai/gpt-oss-20b",
    analysisModel: "openai/gpt-oss-120b",
    free: "Free tier with daily request limits — good for testing.",
    paid: "Developer plan, pay per token.",
    keyUrl: "https://console.groq.com/keys",
    keyColumn: "groqKeyEnc",
    vapiCredential: "groq",
    keyHint: "gsk_…",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    blurb: "One key, hundreds of models (some free).",
    vapiProvider: "openrouter",
    models: [
      { id: "openai/gpt-4.1-mini", label: "openai/gpt-4.1-mini" },
      { id: "google/gemini-2.5-flash", label: "google/gemini-2.5-flash" },
      { id: "anthropic/claude-haiku-4.5", label: "anthropic/claude-haiku-4.5" },
      { id: "meta-llama/llama-3.3-70b-instruct", label: "meta-llama/llama-3.3-70b-instruct" },
    ],
    defaultModel: "openai/gpt-4.1-mini",
    analysisModel: "openai/gpt-4.1-mini",
    anyModel: true,
    free: "Models whose id ends in “:free” cost nothing (low rate limits). Any id from openrouter.ai/models works here.",
    paid: "Prepaid credits, small fee on top of the model price.",
    keyUrl: "https://openrouter.ai/settings/keys",
    keyColumn: "openrouterKeyEnc",
    vapiCredential: "openrouter",
    keyHint: "sk-or-…",
  },
  "deep-seek": {
    id: "deep-seek",
    label: "DeepSeek",
    blurb: "Very low cost.",
    vapiProvider: "deep-seek",
    models: [
      { id: "deepseek-chat", label: "deepseek-chat" },
      { id: "deepseek-flash", label: "deepseek-flash · fastest" },
      { id: "deepseek-reasoner", label: "deepseek-reasoner · reasoning (slow on calls)" },
    ],
    defaultModel: "deepseek-chat",
    analysisModel: "deepseek-chat",
    free: "No free tier; new accounts sometimes get trial credit.",
    paid: "Prepaid credits, very low per-token price.",
    keyUrl: "https://platform.deepseek.com/api_keys",
    keyColumn: "deepseekKeyEnc",
    vapiCredential: "deep-seek",
    keyHint: "sk-…",
  },
};

export const LLM_PROVIDER_IDS = Object.keys(LLM_PROVIDERS) as LlmProviderId[];
export const DEFAULT_LLM = { provider: "openai" as LlmProviderId, model: "gpt-4.1-mini" };

export const isLlmProvider = (v: unknown): v is LlmProviderId => typeof v === "string" && v in LLM_PROVIDERS;

/** Is this model allowed for this provider? (OpenRouter: any well-formed id.) */
export function validLlmModel(provider: string, model: string): boolean {
  if (!isLlmProvider(provider)) return false;
  const p = LLM_PROVIDERS[provider];
  if (p.anyModel) return /^[A-Za-z0-9._\-/:]{3,80}$/.test(model);
  return p.models.some((m) => m.id === model);
}

/** The provider + model an agent uses on calls, falling back to the default for anything unknown. */
export function resolveLlm(provider: string | null | undefined, model: string | null | undefined): { provider: LlmProviderId; model: string; vapiProvider: string } {
  if (provider && model && validLlmModel(provider, model)) return { provider: provider as LlmProviderId, model, vapiProvider: LLM_PROVIDERS[provider as LlmProviderId].vapiProvider };
  // Older agents saved only an OpenAI model name.
  if (model && validLlmModel("openai", model)) return { provider: "openai", model, vapiProvider: "openai" };
  return { ...DEFAULT_LLM, vapiProvider: "openai" };
}

// --- Voices, telephony, platforms: the Connections page -----------------------------------------------

export type ConnectionGroup = "voice-platform" | "telephony" | "ai" | "speech";

export type ConnectionField = {
  name: string;
  label: string;
  column: SecretColumn | PlainColumn;
  secret: boolean;
  placeholder?: string;
};

export type Connection = {
  id: string;
  group: ConnectionGroup;
  label: string;
  what: string;
  free: string;
  paid: string;
  signupUrl: string;
  fields: ConnectionField[];
  /** A real "Test" call exists for this provider. */
  testable: boolean;
};

const secret = (name: string, label: string, column: SecretColumn, placeholder?: string): ConnectionField => ({ name, label, column, secret: true, placeholder });
const plain = (name: string, label: string, column: PlainColumn, placeholder?: string): ConnectionField => ({ name, label, column, secret: false, placeholder });

export const CONNECTIONS: Connection[] = [
  {
    id: "vapi", group: "voice-platform", label: "Vapi",
    what: "Runs the live conversation (listening, the AI model, the voice) and the phone line. Required for real calls.",
    free: "Free starting credit on sign-up; free US numbers (inbound only).",
    paid: "Pay per minute (platform fee + model, voice and telephony).",
    signupUrl: "https://dashboard.vapi.ai",
    fields: [secret("vapiApiKey", "Private API key", "vapiApiKeyEnc"), plain("vapiPublicKey", "Public key (browser test calls)", "vapiPublicKey")],
    testable: true,
  },
  {
    id: "dograh", group: "voice-platform", label: "Dograh",
    what: "Backup voice platform: takes over automatically when Vapi runs out of credit or is down. Optional.",
    free: "Open source; self-host for free, or use the hosted plan's free credit.",
    paid: "Hosted plan, pay per minute.",
    signupUrl: "https://app.dograh.com",
    fields: [secret("dograhApiKey", "API key", "dograhApiKeyEnc")],
    testable: false,
  },
  {
    id: "raya", group: "voice-platform", label: "Raya",
    what: "India-focused voice AI platform (console.getraya.app) with +91 calling and Hindi/regional speech.",
    free: "500 free credits on sign-up.",
    paid: "Credit-based per minute.",
    signupUrl: "https://console.getraya.app",
    fields: [secret("rayaApiKey", "API key", "rayaApiKeyEnc")],
    testable: false,
  },
  {
    id: "twilio", group: "telephony", label: "Twilio",
    what: "Phone numbers for inbound and outbound calls (India and 100+ countries). Imported into Vapi per agent.",
    free: "Trial account with free credit (calls only to verified numbers, with a trial message).",
    paid: "Monthly number rent + per-minute calling.",
    signupUrl: "https://console.twilio.com",
    fields: [plain("twilioAccountSid", "Account SID", "twilioAccountSid", "AC…"), secret("twilioAuthToken", "Auth token", "twilioAuthTokenEnc")],
    testable: true,
  },
  {
    id: "vonage", group: "telephony", label: "Vonage",
    what: "Alternative carrier for phone numbers (add numbers on the Phone numbers page).",
    free: "Free trial credit on sign-up.",
    paid: "Number rent + per-minute calling.",
    signupUrl: "https://dashboard.nexmo.com",
    fields: [plain("vonageApiKey", "API key", "vonageApiKey"), secret("vonageApiSecret", "API secret", "vonageApiSecretEnc")],
    testable: true,
  },
  {
    id: "telnyx", group: "telephony", label: "Telnyx",
    what: "Alternative carrier with low per-minute prices (add numbers on the Phone numbers page).",
    free: "Free trial credit after verification.",
    paid: "Number rent + per-minute calling.",
    signupUrl: "https://portal.telnyx.com",
    fields: [secret("telnyxKey", "API key (v2)", "telnyxKeyEnc", "KEY…")],
    testable: true,
  },
  ...LLM_PROVIDER_IDS.map((id): Connection => {
    const p = LLM_PROVIDERS[id];
    return {
      id, group: "ai", label: p.label,
      what: `${p.blurb} Pick it per agent (Agents → AI model) and for post-call analysis below.`,
      free: p.free, paid: p.paid, signupUrl: p.keyUrl,
      fields: [secret(`${id}Key`, "API key", p.keyColumn, p.keyHint)],
      testable: true,
    };
  }),
  {
    id: "elevenlabs", group: "speech", label: "ElevenLabs",
    what: "Very human, expressive voices (v3 conversational) including Hindi. Choose a voice in Voice Studio.",
    free: "Free plan: about 10,000 characters a month.",
    paid: "Monthly plans by characters.",
    signupUrl: "https://elevenlabs.io/app/settings/api-keys",
    fields: [secret("elevenlabsKey", "API key", "elevenlabsKeyEnc", "sk_…")],
    testable: true,
  },
  {
    id: "cartesia", group: "speech", label: "Cartesia",
    what: "Fast, natural Sonic voices with Hindi and Indian languages.",
    free: "Free plan with monthly credits.",
    paid: "Monthly plans by credits.",
    signupUrl: "https://play.cartesia.ai/keys",
    fields: [secret("cartesiaKey", "API key", "cartesiaKeyEnc", "sk_car_…")],
    testable: true,
  },
  {
    id: "deepgram", group: "speech", label: "Deepgram",
    what: "Speech-to-text on calls (Nova-3, English + Hindi in one sentence). Vapi uses it by default.",
    free: "Free credit on sign-up.",
    paid: "Pay per audio minute.",
    signupUrl: "https://console.deepgram.com",
    fields: [secret("deepgramKey", "API key", "deepgramKeyEnc")],
    testable: true,
  },
  {
    id: "sarvam", group: "speech", label: "Sarvam AI",
    what: "Indian voices (Bulbul) in Hindi and 10 more Indian languages. Choose “Sarvam” as an agent's voice.",
    free: "Free starting credit on sign-up.",
    paid: "Pay per character.",
    signupUrl: "https://dashboard.sarvam.ai",
    fields: [secret("sarvamKey", "API subscription key", "sarvamKeyEnc")],
    testable: true,
  },
];

export const CONNECTION_GROUPS: { id: ConnectionGroup; title: string; sub: string }[] = [
  { id: "voice-platform", title: "Voice platforms", sub: "What runs the live call" },
  { id: "telephony", title: "Telephony", sub: "Phone numbers and carriers" },
  { id: "ai", title: "AI models", sub: "The agent's brain on calls, and post-call analysis" },
  { id: "speech", title: "Voices & speech", sub: "How the agent sounds and listens" },
];

export const connectionById = (id: string) => CONNECTIONS.find((c) => c.id === id) ?? null;

/** SIP-based carriers (Plivo, Exotel, Tata Smartflo …) connect as a SIP trunk; no key is stored here. */
export const SIP_CARRIERS = [
  { id: "plivo", label: "Plivo", note: "Zentrunk SIP trunk; Indian numbers available." },
  { id: "exotel", label: "Exotel", note: "Indian virtual numbers; SIP trunking on request." },
  { id: "tata-smartflo", label: "Tata Smartflo", note: "Indian enterprise numbers; SIP trunk from your Smartflo account manager." },
];

// --- Sarvam (custom voice through this app) ------------------------------------------------------------

export const SARVAM_SPEAKERS: ModelOption[] = [
  { id: "shubh", label: "Shubh · male (default)" },
  { id: "aditya", label: "Aditya · male" },
  { id: "rahul", label: "Rahul · male" },
  { id: "rohan", label: "Rohan · male" },
  { id: "ritu", label: "Ritu · female" },
  { id: "priya", label: "Priya · female" },
  { id: "neha", label: "Neha · female" },
  { id: "pooja", label: "Pooja · female" },
  { id: "simran", label: "Simran · female" },
  { id: "kavya", label: "Kavya · female" },
];

export const SARVAM_MODELS: ModelOption[] = [
  { id: "bulbul:v3", label: "Bulbul v3 · most natural" },
  // bulbul:v4-flash uses different speaker ids (e.g. "simran_en_customer"), so only v3 is offered with these speakers.
];
