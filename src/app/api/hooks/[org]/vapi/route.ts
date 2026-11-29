import type { NextRequest } from "next/server";
import { vapiHook } from "@/lib/hooks";
import { orgByPublicKey } from "@/lib/org";

/** Vapi server URL for one organization (Settings → Integrations shows the exact URL and secret). */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: NextRequest, { params }: { params: Promise<{ org: string }> }) {
  return vapiHook(req, await orgByPublicKey((await params).org));
}
