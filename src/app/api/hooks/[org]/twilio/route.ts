import type { NextRequest } from "next/server";
import { twilioHook } from "@/lib/hooks";
import { orgByPublicKey } from "@/lib/org";
import { siteUrl } from "@/lib/site";

/** Twilio Voice URL for one organization's numbers: hands each call to the first healthy voice provider. */
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ org: string }> }) {
  const key = (await params).org;
  // Twilio signs the public URL it called (Vercel may see a different internal URL).
  return twilioHook(req, await orgByPublicKey(key), `${siteUrl()}/api/hooks/${key}/twilio`);
}
