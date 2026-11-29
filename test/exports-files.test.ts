import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildCsv, buildXlsx, csvField, exportFileName, safeCell } from "../src/lib/exports/files";
import { displayValue, verificationOf } from "../src/lib/exports/rows";

describe("CSV", () => {
  it("quotes commas, quotes and line breaks (RFC 4180)", () => {
    expect(csvField("plain")).toBe("plain");
    expect(csvField("a,b")).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField("line1\nline2")).toBe('"line1\nline2"');
    expect(csvField(null)).toBe("");
    expect(csvField(42)).toBe("42");
  });
  it("neutralises spreadsheet formulas", () => {
    expect(safeCell("=HYPERLINK(\"x\")")).toBe("'=HYPERLINK(\"x\")");
    expect(safeCell("+91 98100 00001")).toBe("'+91 98100 00001");
    expect(safeCell("@cmd")).toBe("'@cmd");
    expect(safeCell("normal")).toBe("normal");
    expect(safeCell(true)).toBe("Yes");
  });
  it("starts with a UTF-8 BOM so Excel shows Hindi correctly", () => {
    const buf = buildCsv([{ key: "a", label: "Name" }, { key: "b", label: "Budget" }], [{ a: "राहुल", b: "80 lakh, negotiable" }]);
    expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(buf.subarray(3).toString("utf8")).toBe('Name,Budget\r\nराहुल,"80 lakh, negotiable"\r\n');
  });
});

describe("XLSX", () => {
  it("builds a workbook ExcelJS can open, with a styled frozen header", async () => {
    const buf = await buildXlsx([
      { name: "Records", columns: [{ key: "call_id", label: "Call ID" }, { key: "q_budget", label: "Budget" }], rows: [{ call_id: 11, q_budget: "80 lakh" }, { call_id: 12, q_budget: "=1+1" }] },
      { name: "Answers", columns: [{ key: "x", label: "X" }], rows: [] },
    ]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Records")!;
    expect(ws.getRow(1).values).toEqual([undefined, "Call ID", "Budget"]);
    expect(ws.getRow(2).getCell(1).value).toBe(11);
    expect(ws.getRow(3).getCell(2).value).toBe("'=1+1");
    expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(wb.getWorksheet("Answers")).toBeTruthy();
  });
  it("names files with the UTC date and time", () => {
    expect(exportFileName("xlsx", new Date("2026-11-30T09:05:00Z"))).toBe("multivoice-export-20261130-0905.xlsx");
    expect(exportFileName("csv", new Date("2026-11-30T09:05:00Z"))).toBe("multivoice-export-20261130-0905.csv");
  });
});

describe("export values", () => {
  it("shows normalised values, falling back to the customer's words", () => {
    expect(displayValue(true, "haan")).toBe("Yes");
    expect(displayValue(8000000, "80 lakh")).toBe("8000000");
    expect(displayValue(["2 BHK", "3 BHK"], "")).toBe("2 BHK, 3 BHK");
    expect(displayValue(null, "Whitefield")).toBe("Whitefield");
    expect(displayValue({ display: "₹80,00,000", value: 8000000 }, "")).toBe("₹80,00,000");
  });
  it("summarises verification per call", () => {
    expect(verificationOf(["verified", "verified"])).toBe("verified");
    expect(verificationOf(["verified", "needs_clarification"])).toBe("partial");
    expect(verificationOf(["extracted"])).toBe("partial");
    expect(verificationOf(["failed", "pending"])).toBe("none");
    expect(verificationOf([])).toBe("none");
  });
});
