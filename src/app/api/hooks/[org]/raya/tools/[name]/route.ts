import type { NextRequest } from "next/server";
import { rayaToolHook } from "@/lib/hooks";
import { orgByPublicKey } from "@/lib/org";

/** Raya HTTP tool endpoint for one organization (book_appointment, book_consultation, search_knowledge, ...). */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: NextRequest, { params }: { params: Promise<{ org: string; name: string }> }) {
  const { org, name } = await params;
  return rayaToolHook(req, await orgByPublicKey(org), name);
}
