import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { dialContact } from "@/lib/dialer";
import { toE164 } from "@/lib/phone";
import { hit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";

/**
 * Public "Get a call" endpoint from the homepage ElevenLabs-style Orb widget.
 * Captures the visitor as a consented CRM lead and triggers an outbound AI call (or schedules an instant callback).
 */
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  if (!hit(`demo-call:${ip}`).ok) {
    return NextResponse.json({ ok: false, message: "Too many call requests. Please wait a few minutes." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as { phone?: string; name?: string };
  const s = await getSettings();
  const phone = toE164(String(body.phone ?? ""), s.defaultCountry);
  if (!phone) {
    return NextResponse.json({ ok: false, message: `Enter a valid phone number (e.g. ${s.defaultCountry}9876543210).` }, { status: 400 });
  }

  const name = String(body.name ?? "").trim().slice(0, 80) || "Website Visitor";
  const contact = await prisma.contact.upsert({
    where: { phone },
    update: { name, consentAt: new Date(), source: "web_demo" },
    create: {
      phone,
      name,
      consentAt: new Date(),
      source: "web_demo",
      tags: ["web-demo"],
      notes: "Requested instant demo callback from homepage widget.",
    },
  });

  try {
    await dialContact(contact.id, { manual: true });
    return NextResponse.json({ ok: true, message: "Calling your phone now! Please pick up." });
  } catch {
    /* Outbound telephony not configured yet (e.g. no Twilio outbound number); queue CRM callback task */
  }

  await prisma.task.create({
    data: {
      type: "CALLBACK",
      title: `Demo callback requested by ${name}`,
      details: `Requested via homepage "Get a call" widget (${phone}).`,
      dueAt: new Date(Date.now() + 15 * 60_000),
      contactId: contact.id,
    },
  });

  return NextResponse.json({
    ok: true,
    message: "Saved to CRM! Your callback request is queued (connect a Twilio outbound number in Settings for instant auto-dial).",
  });
}
