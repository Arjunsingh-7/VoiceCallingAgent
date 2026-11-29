import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runAllDialers } from "@/lib/dialer";
import { badSecret, blocked, requestIp } from "@/lib/rate-limit";

/**
 * Dialer heartbeat for every organization that switched automatic calling on. Vercel Cron calls this with
 * `Authorization: Bearer CRON_SECRET` (see vercel.json); any other scheduler can do the same.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret.length < 16) return false;
  const got = Buffer.from((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(secret);
  return got.length === want.length && timingSafeEqual(got, want);
}

async function tick(req: NextRequest) {
  const ip = requestIp(req.headers);
  if (blocked(ip)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  if (!authorized(req)) {
    badSecret(ip);
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const results = await runAllDialers();
  return NextResponse.json({ organizations: results.length, placed: results.reduce((a, r) => a + r.placed, 0), failed: results.reduce((a, r) => a + r.failed, 0) });
}

export const GET = tick;
export const POST = tick;
