import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";

const esc = (v: unknown) => {
  const s = String(v ?? "").replace(/"/g, '""');
  return /[",\n\r]/.test(s) ? `"${s}"` : s;
};

/** Download Contacts or Call Logs as a CSV spreadsheet for CRM reporting. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  const type = req.nextUrl.searchParams.get("type") === "calls" ? "calls" : "contacts";

  if (type === "calls") {
    const rows = await prisma.call.findMany({
      orderBy: { startedAt: "desc" },
      take: 2000,
      include: { contact: { select: { name: true, phone: true } } },
    });
    const header = ["ID", "Direction", "Provider", "Contact", "Phone", "Status", "Outcome", "DurationSec", "StartedAt", "Summary"];
    const lines = [
      header.join(","),
      ...rows.map((r) =>
        [
          r.id,
          r.direction,
          r.provider,
          r.contact?.name ?? "",
          r.contact?.phone ?? r.fromNumber ?? r.toNumber ?? "",
          r.status,
          r.outcome ?? "",
          r.durationSec ?? 0,
          r.startedAt.toISOString(),
          r.summary ?? "",
        ]
          .map(esc)
          .join(","),
      ),
    ];
    return new NextResponse(lines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="multivoice-calls.csv"',
      },
    });
  }

  const rows = await prisma.contact.findMany({ orderBy: { createdAt: "desc" }, take: 5000 });
  const header = ["ID", "Name", "Phone", "Email", "Company", "City", "Status", "Consent", "Attempts", "Tags", "CreatedAt"];
  const lines = [
    header.join(","),
    ...rows.map((r) =>
      [r.id, r.name ?? "", r.phone, r.email ?? "", r.company ?? "", r.city ?? "", r.status, r.consentAt ? "yes" : "no", r.attempts, r.tags.join(";"), r.createdAt.toISOString()]
        .map(esc)
        .join(","),
    ),
  ];
  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="multivoice-contacts.csv"',
    },
  });
}
