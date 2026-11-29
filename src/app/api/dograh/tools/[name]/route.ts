import type { NextRequest } from "next/server";
import { dograhToolHook, platformOrg } from "@/lib/hooks";

/** Old single-account URL (platform owner only). New setups use /api/hooks/<org>/dograh/tools/<name>. */
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function POST(req: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  return dograhToolHook(req, await platformOrg(), (await params).name);
}
