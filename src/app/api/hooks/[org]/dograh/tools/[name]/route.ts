import type { NextRequest } from "next/server";
import { dograhToolHook } from "@/lib/hooks";
import { orgByPublicKey } from "@/lib/org";

/** Dograh HTTP API tools for one organization: /api/hooks/<org>/dograh/tools/search_knowledge … */
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function POST(req: NextRequest, { params }: { params: Promise<{ org: string; name: string }> }) {
  const p = await params;
  return dograhToolHook(req, await orgByPublicKey(p.org), p.name);
}
