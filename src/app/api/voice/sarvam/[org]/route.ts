import { NextResponse, type NextRequest } from "next/server";
import { orgEntitlement } from "@/lib/billing/entitlement";
import { decrypt } from "@/lib/crypto";
import { orgByPublicKey, orgKeys } from "@/lib/org";
import { badSecret, blocked, hit, requestIp } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { SarvamError, languageOf, modelOf, paceOf, sarvamPcm, speakerOf, validRate } from "@/lib/telephony/sarvam";
import { webhookAuthorized } from "@/lib/vapi";

/**
 * Vapi custom-voice endpoint for Sarvam (Bulbul) voices: /api/voice/sarvam/<org public key>?speaker=…&model=…&lang=…&pace=…
 * Authenticated with the organization's webhook secret (Bearer), like the other provider webhooks.
 * Answers raw PCM (mono, 16-bit LE) at the sample rate Vapi asked for.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status: number) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: NextRequest, ctx: { params: Promise<{ org: string }> }) {
  const ip = requestIp(req.headers);
  if (blocked(ip)) return json({ error: "Too many requests" }, 429);
  const { org: publicKey } = await ctx.params;
  const org = await orgByPublicKey(publicKey);
  if (!org) {
    badSecret(ip);
    return json({ error: "Unknown account" }, 404);
  }
  const s = await getSettings(org.id);
  if (!webhookAuthorized(req.headers, (await orgKeys(org, s)).webhookSecret)) {
    badSecret(ip);
    return json({ error: "Unauthorized" }, 401);
  }
  if (!(await orgEntitlement(org.id)).active) return json({ error: "Plan required" }, 402);
  if (!hit(`sarvam:${org.id}`, 900, 60_000).ok) return json({ error: "Too many requests" }, 429);

  const raw = await req.text();
  if (raw.length > 40_000) return json({ error: "Too large" }, 413);
  let body: { message?: { type?: string; text?: unknown; sampleRate?: unknown } };
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    return json({ error: "Bad JSON" }, 400);
  }
  const m = body.message;
  if (m?.type !== "voice-request") return json({ error: "Expected a voice-request message" }, 400);
  const text = typeof m.text === "string" ? m.text.trim() : "";
  const sampleRate = Number(m.sampleRate);
  if (!text) return json({ error: "No text" }, 400);
  if (!validRate(sampleRate)) return json({ error: "sampleRate must be 8000, 16000, 22050 or 24000" }, 400);

  const apiKey = decrypt((s as unknown as { sarvamKeyEnc?: string | null }).sarvamKeyEnc);
  if (!apiKey) return json({ error: "No Sarvam API key saved for this workspace (Connections page)." }, 424);

  const q = req.nextUrl.searchParams;
  try {
    const pcm = await sarvamPcm({ apiKey, text, sampleRate, speaker: speakerOf(q.get("speaker")), model: modelOf(q.get("model")), language: languageOf(q.get("lang")), pace: paceOf(q.get("pace")) });
    return new NextResponse(new Uint8Array(pcm), { status: 200, headers: { "Content-Type": "application/octet-stream", "Content-Length": String(pcm.length), "Cache-Control": "no-store" } });
  } catch (e) {
    const status = e instanceof SarvamError ? e.status : 500;
    // The message never contains the key (it is only sent as a header).
    console.warn("[sarvam voice]", org.id, e instanceof Error ? e.message.slice(0, 200) : "error");
    // 424: the workspace's Sarvam key was refused; 502: Sarvam failed or was unreachable.
    return json({ error: "Voice synthesis failed" }, status === 401 || status === 403 ? 424 : 502);
  }
}
