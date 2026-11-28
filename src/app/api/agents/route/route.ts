import { NextResponse, type NextRequest } from "next/server";
import { classifyCallerIntent } from "@/lib/agent-router";
import { getUser } from "@/lib/auth/guard";
import { INDUSTRY_META } from "@/lib/industries";
import { answerText, KNOWLEDGE_MIN_CONFIDENCE, searchKnowledge } from "@/lib/knowledge/search";

/** Test live multi-agent intent routing + knowledge lookup from the /app/agents Studio. */
export async function POST(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { text?: string };
  const text = String(body.text ?? "").trim().slice(0, 400);
  if (text.length < 2) {
    return NextResponse.json({ error: "Enter a sample caller message." }, { status: 400 });
  }

  const [intent, hits] = await Promise.all([classifyCallerIntent(text), searchKnowledge(text, 2)]);
  const meta = INDUSTRY_META[intent.industry];
  const top = hits[0];

  return NextResponse.json({
    industry: intent.industry,
    label: meta.label,
    confidence: intent.confidence,
    engine: intent.engine,
    qualificationFocus: meta.qualificationFocus,
    knowledgeHit: top && top.confidence >= KNOWLEDGE_MIN_CONFIDENCE ? { title: top.title, text: answerText(top.text, 260) } : null,
  });
}
