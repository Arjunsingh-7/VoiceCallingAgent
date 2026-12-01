import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { chatProviders, chatWithFallback, type ChatKeys } from "@/lib/ai/chat";
import { cleanHistory, demoReply, demoSystemPrompt, sanitizeReply } from "@/lib/demo-bot";
import { DEMO_INDUSTRIES, type DemoIndustry } from "@/lib/demo-content";
import { demoKnowledge } from "@/lib/demo-agents";
import { loadOrg, orgKeys, platformOrgId } from "@/lib/org";
import { hit, requestIp } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";

/**
 * The website demo bot with a real AI brain (public, same-origin only via middleware). The visitor's
 * conversation goes to a free-tier LLM with the PLATFORM's keys (server-side only), grounded on the demo
 * business's facts. The built-in FAQ bot (demoReply) answers whenever the AI is unavailable, rate-limited
 * or slow, so the demo always works. Nothing is stored; no key or provider name ever reaches the browser.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const Input = z.object({
  industry: z.enum(DEMO_INDUSTRIES as [string, ...string[]]),
  messages: z.array(z.unknown()).max(40),
  lang: z.enum(["auto", "en", "hi"]).optional(),
  state: z.unknown().optional(),
});

/** Platform keys: the owner's Connections page, else the server environment. Never the visitor's. */
async function platformChatKeys(): Promise<ChatKeys> {
  const env = { geminiKey: process.env.GEMINI_API_KEY?.trim() || null, groqKey: process.env.GROQ_API_KEY?.trim() || null, openrouterKey: process.env.OPENROUTER_API_KEY?.trim() || null };
  try {
    const id = await platformOrgId();
    const org = id ? await loadOrg(id) : null;
    if (!org) return env;
    const k = await orgKeys(org, await getSettings(org.id));
    return { geminiKey: k.geminiKey ?? env.geminiKey, groqKey: k.groqKey ?? env.groqKey, openrouterKey: k.openrouterKey ?? env.openrouterKey };
  } catch {
    return env;
  }
}

export async function POST(req: NextRequest) {
  const ip = requestIp(req.headers);
  const limit = hit(`demo:${ip}`, 40, 5 * 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Too many messages. Please wait a few minutes." }, { status: 429, headers: { "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)) } });
  const raw = await req.text();
  if (raw.length > 12_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const parsed = Input.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 422 });
  const history = cleanHistory(parsed.data.messages);
  if (!history) return NextResponse.json({ error: "Invalid request" }, { status: 422 });
  const industry = parsed.data.industry as DemoIndustry;
  const message = history[history.length - 1].content;
  const t = Date.now();

  // The built-in bot always runs: it is the fallback, it keeps the booking state, and it decides the language.
  const rule = demoReply(industry, message, parsed.data.state, parsed.data.lang);
  // Safety answers stay deterministic.
  if (rule.intent === "emergency") return NextResponse.json({ ...rule, ai: false, ms: Date.now() - t });

  // A daily AI budget per address (free tiers are small); past it the built-in bot answers.
  const budget = hit(`demo-ai:${ip}`, 150, 24 * 60 * 60_000);
  const providers = budget.ok ? chatProviders(await platformChatKeys()) : [];
  const answer = providers.length
    ? await chatWithFallback(providers, { system: demoSystemPrompt(industry, rule.lang, await demoKnowledge(industry)), messages: history, maxTokens: 220, temperature: 0.5, deadlineMs: 9500 })
    : null;
  const reply = answer ? sanitizeReply(answer.text) : "";
  if (!reply) return NextResponse.json({ ...rule, ai: false, ms: Date.now() - t });
  return NextResponse.json({ reply, state: rule.state, intent: rule.intent, lang: rule.lang, ai: true, ms: Date.now() - t });
}
