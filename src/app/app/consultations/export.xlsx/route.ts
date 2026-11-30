import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth/guard";
import { CONSULTATION_SHEET_HEADER, consultationRow, isConsultationStatus } from "@/lib/consultation-logic";
import { MAX_CONSULTATION_EXPORT, consultationSelect, consultationWhere } from "@/lib/consultations";
import { buildXlsx, CONTENT_TYPES } from "@/lib/exports/files";
import { getSettings } from "@/lib/settings";
import { siteUrl } from "@/lib/site";
import { forOrg } from "@/lib/tenant";
import { audit } from "@/lib/audit";

/** The workspace's consultations as an Excel file (signed-in members of this workspace only; never cached). */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const q = req.nextUrl.searchParams;
  const status = q.get("status");
  const where = consultationWhere({ status: isConsultationStatus(status) ? status : null, tests: q.get("tests") === "1", q: q.get("q") });
  const [s, rows] = await Promise.all([
    getSettings(user.orgId),
    forOrg(user.orgId).consultation.findMany({ where, orderBy: { createdAt: "desc" }, take: MAX_CONSULTATION_EXPORT, select: consultationSelect }),
  ]);
  const app = siteUrl();
  const columns = CONSULTATION_SHEET_HEADER.map((label, i) => ({ key: `c${i}`, label }));
  const data = rows.map((c) => Object.fromEntries(consultationRow({ ...c, agentName: c.agent?.name ?? null }, app, s.timezone).map((v, i) => [`c${i}`, v])));
  const file = await buildXlsx([{ name: "Consultations", columns, rows: data }]);
  await audit(user.orgId, user.id, "consultation.export", "Consultation", undefined, { rows: rows.length });
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: s.timezone }).format(new Date());
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": CONTENT_TYPES.xlsx,
      "Content-Disposition": `attachment; filename="consultations-${day}.xlsx"`,
      "Cache-Control": "no-store, private",
    },
  });
}
