import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth/guard";
import { getSettings } from "@/lib/settings";
import { prisma } from "@/lib/db";
import { TX_KIND, txDescription } from "../tx";

/** The workspace's wallet ledger as CSV (signed-in members of this workspace only). */
export const dynamic = "force-dynamic";

const MAX_ROWS = 20_000;

/** Quote a CSV cell; a leading = + - @ is neutralised so spreadsheets never run it as a formula. */
function cell(v: string | number | null | undefined) {
  let s = v === null || v === undefined ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const s = await getSettings(user.orgId);
  const rows = await prisma.walletTransaction.findMany({ where: { organizationId: user.orgId }, orderBy: { createdAt: "desc" }, take: MAX_ROWS });
  const date = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: s.timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  const lines = [
    ["Date", "Type", "Description", "Call ID", "Billed seconds", "Rate (INR/min)", "Amount (INR)", "Balance after (INR)", "Reference"].join(","),
    ...rows.map((t) =>
      [
        cell(date(t.createdAt)),
        cell(TX_KIND[t.kind] ?? t.kind),
        cell(txDescription(t)),
        cell(t.callId),
        cell(t.billedSeconds),
        cell(t.ratePaisePerMin !== null ? (t.ratePaisePerMin / 100).toFixed(2) : null),
        cell((t.amountPaise / 100).toFixed(2)),
        cell((t.balanceAfterPaise / 100).toFixed(2)),
        cell(t.reference),
      ].join(","),
    ),
  ];
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: s.timezone }).format(new Date());
  return new NextResponse(`﻿${lines.join("\r\n")}\r\n`, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="wallet-transactions-${day}.csv"` },
  });
}
