import type { NextRequest } from "next/server";
import { platformOrg, twilioHook } from "@/lib/hooks";
import { siteUrl } from "@/lib/site";

/** Old single-account URL (platform owner only). New setups use /api/hooks/<org>/twilio. */
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return twilioHook(req, await platformOrg(), `${siteUrl()}/api/twilio/voice`);
}
