import type { NextRequest } from "next/server";
import { rayaHook } from "@/lib/hooks";
import { orgByPublicKey } from "@/lib/org";

/** Raya Voice AI webhook for one organization. */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: NextRequest, { params }: { params: Promise<{ org: string }> }) {
  return rayaHook(req, await orgByPublicKey((await params).org));
}
