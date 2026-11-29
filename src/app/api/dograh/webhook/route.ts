import type { NextRequest } from "next/server";
import { dograhHook, platformOrg } from "@/lib/hooks";

/** Old single-account URL (platform owner only). New setups use /api/hooks/<org>/dograh. */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  return dograhHook(req, await platformOrg());
}
