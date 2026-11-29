import ExcelJS from "exceljs";
import type { ExportColumn } from "./rows";

/** Excel / CSV builders (pure: rows in, file bytes out). Unit-tested. */

export type SheetData = { name: string; columns: ExportColumn[]; rows: Record<string, unknown>[] };

/** Cells that start with = + - @ (or tab / CR) are prefixed with ' so spreadsheet apps never run them as formulas. */
export function safeCell(v: unknown): string | number {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? v : "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/** RFC 4180: quote fields containing comma, quote, CR or LF; double inner quotes. */
export function csvField(v: unknown): string {
  const s = String(safeCell(v));
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV with a UTF-8 byte-order mark, so Excel opens Hindi / special characters correctly. */
export function buildCsv(columns: ExportColumn[], rows: Record<string, unknown>[]): Buffer {
  const lines = [columns.map((c) => csvField(c.label)).join(",")];
  for (const r of rows) lines.push(columns.map((c) => csvField(r[c.key])).join(","));
  return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(lines.join("\r\n") + "\r\n", "utf8")]);
}

const BRAND = "FF059669";

export async function buildXlsx(sheets: SheetData[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "MultiVoice";
  wb.created = new Date();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = s.columns.map((c) => {
      const longest = Math.max(c.label.length, ...s.rows.slice(0, 500).map((r) => String(safeCell(r[c.key])).length));
      return { header: c.label, key: c.key, width: Math.min(60, Math.max(10, longest + 2)) };
    });
    for (const r of s.rows) ws.addRow(Object.fromEntries(s.columns.map((c) => [c.key, safeCell(r[c.key])])));
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
    head.alignment = { vertical: "middle" };
    head.height = 22;
    if (s.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: s.columns.length } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export const exportFileName = (format: "xlsx" | "csv", now = new Date()) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `multivoice-export-${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}-${p(now.getUTCHours())}${p(now.getUTCMinutes())}.${format}`;
};

export const CONTENT_TYPES = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
} as const;
