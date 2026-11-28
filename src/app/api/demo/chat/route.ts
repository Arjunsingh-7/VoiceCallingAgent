import { NextResponse, type NextRequest } from "next/server";
import { answerText, KNOWLEDGE_MIN_CONFIDENCE, searchKnowledge } from "@/lib/knowledge/search";
import { INDUSTRY_META, type IndustryKey } from "@/lib/industries";
import { hit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";

/**
 * Public demo chat & config endpoint for the landing page Orb widget.
 * GET returns public assistantId + industry info (no secrets).
 * POST answers visitor questions using the Knowledge Base + optional OpenAI LLM.
 */
export async function GET() {
  const s = await getSettings();
  const ind = INDUSTRY_META[(s.industry as IndustryKey) in INDUSTRY_META ? (s.industry as IndustryKey) : "GENERAL"];
  return NextResponse.json({
    assistantId: s.vapiAssistantId || null,
    agentName: s.agentName,
    businessName: s.businessName,
    industry: ind.label,
  });
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  if (!hit(`demo-chat:${ip}`).ok) {
    return NextResponse.json({ reply: "Too many messages. Please wait a minute and try again." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as { message?: string };
  const q = String(body.message ?? "").trim().slice(0, 400);
  if (q.length < 2) {
    return NextResponse.json({ reply: "Please type a question so I can help." });
  }

  const [s, hits] = await Promise.all([getSettings(), searchKnowledge(q, 3)]);
  const top = hits[0];
  const ind = INDUSTRY_META[(s.industry as IndustryKey) in INDUSTRY_META ? (s.industry as IndustryKey) : "GENERAL"];

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    try {
      const context = hits.length
        ? hits.map((h) => `${h.heading || h.title}: ${answerText(h.text, 400)}`).join("\n")
        : "No specific document passage matched.";
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.3,
          max_tokens: 180,
          messages: [
            {
              role: "system",
              content: `You are ${s.agentName}, AI assistant for ${s.businessName} (${ind.label}). Reply concisely in 1-3 sentences. Match the user's language (Hindi/Hinglish/English). Use the context below when relevant; for general questions, answer helpfully.\n\nContext:\n${context}`,
            },
            { role: "user", content: q },
          ],
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (res.ok) {
        const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
        const text = j.choices?.[0]?.message?.content?.trim();
        if (text) return NextResponse.json({ reply: text, source: top?.title ?? null });
      }
    } catch {
      /* fallback to knowledge base answer */
    }
  }

  if (top && top.confidence >= KNOWLEDGE_MIN_CONFIDENCE) {
    return NextResponse.json({ reply: answerText(top.text, 450), source: top.title });
  }

  if (/hindi|hinglish|namaste|kya|kaise|bataye/i.test(q)) {
    return NextResponse.json({
      reply: `Namaste! Main ${s.agentName} hoon (${ind.label}). Aap mujhse hamari services, timing, ya appointment booking ke baare mein pooch sakte hain — ya 'Voice' tab par click karke seedha baat kar sakte hain!`,
    });
  }

  return NextResponse.json({
    reply: `Hi! I'm ${s.agentName} for ${s.businessName} (${ind.label}). You can ask about our services, hours, or click "Call Agent" to speak with me live in your browser.`,
  });
}
