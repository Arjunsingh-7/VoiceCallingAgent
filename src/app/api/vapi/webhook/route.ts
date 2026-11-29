import type { NextRequest } from "next/server";
import { platformOrg, vapiHook } from "@/lib/hooks";

/** Old single-account URL: kept for installs set up before multi-account support (platform owner only). */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  return vapiHook(req, await platformOrg());
}
