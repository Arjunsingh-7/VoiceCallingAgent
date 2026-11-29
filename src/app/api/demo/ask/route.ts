import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { demoReply } from "@/lib/demo-bot";
import { DEMO_INDUSTRIES } from "@/lib/demo-content";
import { hit, requestIp } from "@/lib/rate-limit";

/**
 * The website demo's chat/voice brain (public). Same-origin only (middleware), small bodies, rate-limited
 * per address, and it reads and writes nothing: the demo FAQ is built-in example content.
 */
const Input = z.object({
  industry: z.enum(DEMO_INDUSTRIES as [string, ...string[]]),
  message: z.string().max(300),
  lang: z.enum(["auto", "en", "hi"]).optional(),
  state: z.unknown().optional(),
});

export async function POST(req: NextRequest) {
  const ip = requestIp(req.headers);
  const limit = hit(`demo:${ip}`, 40, 5 * 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Too many messages. Please wait a few minutes." }, { status: 429, headers: { "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)) } });
  const raw = await req.text();
  if (raw.length > 4000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const parsed = Input.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 422 });
  const { industry, message, lang, state } = parsed.data;
  const t = Date.now();
  const turn = demoReply(industry as (typeof DEMO_INDUSTRIES)[number], message, state, lang);
  return NextResponse.json({ ...turn, ms: Date.now() - t });
}
