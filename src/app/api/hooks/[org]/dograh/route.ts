import type { NextRequest } from "next/server";
import { dograhHook } from "@/lib/hooks";
import { orgByPublicKey } from "@/lib/org";

/** Dograh webhook node for one organization. */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: NextRequest, { params }: { params: Promise<{ org: string }> }) {
  return dograhHook(req, await orgByPublicKey((await params).org));
}
