import { NextResponse, type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { alreadyProcessed, markProcessed } from "@/lib/billing/apply";
import { razorpayKeys } from "@/lib/billing/provider-config";
import { verifyRazorpayWebhook } from "@/lib/billing/signatures";
import { handleRazorpayEvent } from "@/lib/billing/webhooks";
import { badSecret, blocked, requestIp } from "@/lib/rate-limit";
import { logOps } from "@/lib/ops";

/**
 * Razorpay webhook (Dashboard → Settings → Webhooks). Signed with RAZORPAY_WEBHOOK_SECRET
 * (X-Razorpay-Signature = HMAC-SHA256 of the raw body). Each event is applied once (X-Razorpay-Event-Id).
 * Wallet recharges: order.paid / payment.captured credit the wallet (once per payment, however many events
 * arrive). Legacy subscription events are still handled.
 */
export async function POST(req: NextRequest) {
  const ip = requestIp(req.headers);
  if (blocked(ip)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const raw = await req.text();
  if (raw.length > 512_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  if (!verifyRazorpayWebhook(raw, req.headers.get("x-razorpay-signature"), razorpayKeys().webhookSecret)) {
    badSecret(ip);
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  let body: Parameters<typeof handleRazorpayEvent>[0];
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const eventId = req.headers.get("x-razorpay-event-id")?.slice(0, 120) || `sha256:${createHash("sha256").update(raw).digest("hex")}`;
  if (await alreadyProcessed("razorpay", eventId)) return NextResponse.json({ ok: true, duplicate: true });
  try {
    const out = await handleRazorpayEvent(body);
    await markProcessed("razorpay", eventId, String(body.event ?? "unknown"), out.orgId);
    return NextResponse.json({ ok: true, result: out.result });
  } catch (e) {
    console.error("[billing razorpay]", e instanceof Error ? e.message : e);
    await logOps("payment", e);
    // Not recorded as processed: Razorpay retries the delivery.
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
