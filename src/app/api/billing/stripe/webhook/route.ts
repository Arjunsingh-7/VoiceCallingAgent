import { NextResponse, type NextRequest } from "next/server";
import { alreadyProcessed, markProcessed } from "@/lib/billing/apply";
import { stripeKeys } from "@/lib/billing/provider-config";
import { verifyStripeSignature } from "@/lib/billing/signatures";
import { handleStripeEvent } from "@/lib/billing/webhooks";
import { badSecret, blocked, requestIp } from "@/lib/rate-limit";

/**
 * Stripe webhook (Developers → Webhooks). Verifies the Stripe-Signature header with STRIPE_WEBHOOK_SECRET
 * (5-minute tolerance) and applies each event id once.
 */
export async function POST(req: NextRequest) {
  const ip = requestIp(req.headers);
  if (blocked(ip)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const raw = await req.text();
  if (raw.length > 512_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  const check = verifyStripeSignature(raw, req.headers.get("stripe-signature"), stripeKeys().webhookSecret);
  if (!check.ok) {
    badSecret(ip);
    return NextResponse.json({ error: `Invalid signature (${check.reason})` }, { status: 401 });
  }
  let event: Parameters<typeof handleStripeEvent>[0];
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const eventId = typeof event.id === "string" ? event.id.slice(0, 120) : null;
  if (!eventId) return NextResponse.json({ error: "Missing event id" }, { status: 400 });
  if (await alreadyProcessed("stripe", eventId)) return NextResponse.json({ ok: true, duplicate: true });
  try {
    const out = await handleStripeEvent(event);
    await markProcessed("stripe", eventId, String(event.type ?? "unknown"), out.orgId);
    return NextResponse.json({ ok: true, result: out.result });
  } catch (e) {
    console.error("[billing stripe]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
