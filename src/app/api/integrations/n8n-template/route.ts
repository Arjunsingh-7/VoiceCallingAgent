import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth/guard";
import { callsToSheetWorkflow, leadToCallWorkflow } from "@/lib/integrations/n8n-template";
import { siteUrl } from "@/lib/site";

/** Downloads a ready-to-import n8n workflow with this app's address filled in (signed-in members only). */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await getUser())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const kind = req.nextUrl.searchParams.get("kind") === "lead-to-call" ? "lead-to-call" : "calls-to-sheet";
  const app = siteUrl().replace(/\/+$/, "");
  const body = kind === "lead-to-call" ? leadToCallWorkflow(app) : callsToSheetWorkflow(app);
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="multivoice-${kind}.n8n.json"` },
  });
}
