import { sectionsFromText, type Section } from "./chunker";
import { KNOWLEDGE_FORMATS, type UploadKind } from "./formats";

/**
 * File loaders for knowledge uploads: PDF, Word, Excel, PowerPoint, HTML, TXT, Markdown, CSV, JSON.
 * Heavy parsers are imported lazily so they never load on normal requests. Office files are zip archives of
 * XML and are read with jszip (no extra parser).
 */

export { KNOWLEDGE_ACCEPT, KNOWLEDGE_FORMAT_LABEL, type UploadKind } from "./formats";

export const SUPPORTED_UPLOADS = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/html": "html",
  "text/plain": "txt",
  "text/markdown": "md",
  "text/csv": "csv",
  "application/json": "json",
} as const satisfies Record<string, UploadKind>;

/** The file's extension decides (the type a browser reports can be wrong); the reported type is only a fallback. */
export function kindFromName(fileName: string, mime?: string): UploadKind | null {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext && ext in KNOWLEDGE_FORMATS) return KNOWLEDGE_FORMATS[ext as keyof typeof KNOWLEDGE_FORMATS];
  if (mime && mime in SUPPORTED_UPLOADS) return SUPPORTED_UPLOADS[mime as keyof typeof SUPPORTED_UPLOADS];
  return null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
/** XML / HTML entities, including numeric ones (&#8377; → ₹). */
export const decodeEntities = (t: string) =>
  t
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, h: string) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d{1,7});/g, (_, d: string) => safeChar(Number(d)))
    .replace(/&(#39|amp|lt|gt|quot|apos|nbsp);/g, (_, e: string) => ENTITIES[e] ?? "");
const safeChar = (n: number) => (n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "");

/**
 * Web page → text with its headings as "## …" lines. Scripts, styles, navigation, header, footer and forms
 * are dropped, so menus and cookie banners do not become "knowledge".
 */
export function htmlToText(html: string): string {
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;
  return decodeEntities(
    body
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(script|style|noscript|svg|nav|header|footer|form|iframe|template)\b[\s\S]*?<\/\1>/gi, "")
      .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_, t: string) => `\n## ${t.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()}\n`)
      .replace(/<(summary|dt)[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t: string, t: string) => `\n## ${t.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()}\n`)
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<\/(p|div|section|article|li|tr|table|ul|ol|dd|blockquote)>|<br\s*\/?>/gi, "\n")
      .replace(/<\/t[dh]>/gi, " | ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ------------------------------------------------------------------ Office files (zip of XML)

type Zip = { files: Record<string, { async(t: "string"): Promise<string>; _data?: { uncompressedSize?: number } }> };
const MAX_XML = 40_000_000; // refuse "zip bombs": no single part may unpack beyond 40 MB

async function openZip(buf: Buffer): Promise<Zip> {
  const { default: JSZip } = await import("jszip");
  try {
    return (await JSZip.loadAsync(buf)) as unknown as Zip;
  } catch {
    throw new Error("This file is not a valid Office document (it may be an old .xls/.ppt: save it as .xlsx/.pptx).");
  }
}
async function part(zip: Zip, name: string): Promise<string | null> {
  const f = zip.files[name];
  if (!f) return null;
  if ((f._data?.uncompressedSize ?? 0) > MAX_XML) throw new Error("This file is too large to read.");
  return f.async("string");
}
const naturalSort = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Column letters → 0-based index ("A" → 0, "AB" → 27). */
const colIndex = (ref: string) => [...(ref.match(/^[A-Z]+/)?.[0] ?? "A")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/**
 * Excel workbook → one CSV block per sheet, each preceded by a "#### Sheet: <name>" line (read back by
 * toSections, which turns every row into its own passage). Formulas give their last saved value.
 */
export async function xlsxToText(buf: Buffer): Promise<string> {
  const zip = await openZip(buf);
  const shared: string[] = [];
  const sst = await part(zip, "xl/sharedStrings.xml");
  if (sst) for (const si of sst.match(/<si>[\s\S]*?<\/si>/g) ?? []) shared.push(decodeEntities((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, "")).join("")));
  const wb = (await part(zip, "xl/workbook.xml")) ?? "";
  const rels = (await part(zip, "xl/_rels/workbook.xml.rels")) ?? "";
  const target = (rid: string) => rels.match(new RegExp(`<Relationship[^>]*Id="${rid}"[^>]*Target="([^"]+)"`))?.[1] ?? rels.match(new RegExp(`<Relationship[^>]*Target="([^"]+)"[^>]*Id="${rid}"`))?.[1];
  let sheets = [...wb.matchAll(/<sheet\b[^>]*name="([^"]*)"[^>]*r:id="([^"]+)"/g)].map((m) => ({ name: decodeEntities(m[1]), path: target(m[2]) }));
  if (!sheets.length) sheets = Object.keys(zip.files).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort(naturalSort).map((f, i) => ({ name: `Sheet ${i + 1}`, path: f }));
  const blocks: string[] = [];
  let rowsLeft = 50_000;
  for (const sh of sheets) {
    if (!sh.path) continue;
    const path = sh.path.startsWith("/") ? sh.path.slice(1) : sh.path.startsWith("xl/") ? sh.path : `xl/${sh.path}`;
    const xml = await part(zip, path);
    if (!xml) continue;
    const lines: string[] = [];
    for (const row of xml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) ?? []) {
      if (rowsLeft-- <= 0) break;
      const cells: string[] = [];
      for (const c of row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) ?? []) {
        const ref = c.match(/\br="([A-Z]+)\d+"/)?.[1];
        const type = c.match(/\bt="(\w+)"/)?.[1];
        const v = c.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        let text = "";
        if (type === "s" && v !== undefined) text = shared[Number(v)] ?? "";
        else if (type === "inlineStr") text = decodeEntities((c.match(/<t[^>]*>([\s\S]*?)<\/t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, "")).join(""));
        else if (type === "b") text = v === "1" ? "Yes" : "No";
        else if (v !== undefined) text = decodeEntities(v);
        const i = ref ? colIndex(ref) : cells.length;
        if (i > 200) continue;
        while (cells.length < i) cells.push("");
        cells[i] = text.replace(/\s+/g, " ").trim();
      }
      if (cells.some(Boolean)) lines.push(cells.map(csvCell).join(","));
    }
    if (lines.length) blocks.push(`#### Sheet: ${sh.name}\n${lines.join("\n")}`);
  }
  return blocks.join("\n\n");
}

/** PowerPoint → "## Slide N: <title>" sections with the slide's text (and speaker notes). */
export async function pptxToText(buf: Buffer): Promise<string> {
  const zip = await openZip(buf);
  const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort(naturalSort);
  const out: string[] = [];
  for (const [i, f] of slides.entries()) {
    const xml = (await part(zip, f)) ?? "";
    const paras = (xml.match(/<a:p>[\s\S]*?<\/a:p>/g) ?? [])
      .map((p) => decodeEntities((p.match(/<a:t>([\s\S]*?)<\/a:t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, "")).join("")).replace(/\s+/g, " ").trim())
      .filter(Boolean);
    const notesXml = await part(zip, f.replace("slides/slide", "notesSlides/notesSlide"));
    const notes = notesXml ? (notesXml.match(/<a:t>([\s\S]*?)<\/a:t>/g) ?? []).map((t) => decodeEntities(t.replace(/<[^>]+>/g, ""))).join(" ").replace(/\s+/g, " ").replace(/^\d+$/, "").trim() : "";
    if (!paras.length && !notes) continue;
    const [title, ...rest] = paras;
    out.push(`## Slide ${i + 1}: ${title.slice(0, 200)}\n${rest.map((p) => (/[.!?:]$/.test(p) ? p : `${p}.`)).join("\n")}${notes ? `\n${notes}` : ""}`);
  }
  return out.join("\n\n");
}
/** Word document → text that keeps Word headings as "## …" lines, so each FAQ question stays with its answer. */
function docxHtmlToText(html: string) {
  return html
    .replace(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi, (_, t: string) => `\n## ${t.replace(/<[^>]+>/g, "").trim()}\n`)
    // A paragraph that is all bold and ends with "?" is a question heading too (how most people write FAQs in Word).
    .replace(/<p[^>]*>\s*<(strong|b)>([^<]{3,250}\?)\s*<\/\1>\s*<\/p>/gi, (_, _t: string, q: string) => `\n## ${q.trim()}\n`)
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/(p|li|tr|table|ul|ol)>|<br\s*\/?>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#39|amp|lt|gt|quot|apos|nbsp);/g, (_, e: string) => ENTITIES[e] ?? "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * PDF pages → clean text: drops running headers/footers and page numbers, re-joins words split by a
 * hyphen at the end of a line and lines that wrap inside a paragraph, keeps headings and list items apart.
 */
export function cleanPdfPages(pages: string[]): string {
  const split = pages.map((p) => p.replace(/\r/g, "").split("\n").map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim()));
  const pageNo = /^(page\s*)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?$|^[-–]\s*\d{1,4}\s*[-–]$/i;
  // Lines at the top or bottom of many pages (company name, "Confidential", "Page 3 of 90") are page furniture.
  const edge = (lines: string[]) => {
    const real = lines.filter((l) => l && !pageNo.test(l));
    return [...real.slice(0, 2), ...real.slice(-1)];
  };
  const seen = new Map<string, number>();
  for (const lines of split) for (const l of new Set(edge(lines).map((x) => x.replace(/\d+/g, "#")))) if (l && l.length < 90) seen.set(l, (seen.get(l) ?? 0) + 1);
  const furniture = pages.length >= 4 ? new Set([...seen].filter(([, n]) => n >= Math.max(3, pages.length * 0.5)).map(([l]) => l)) : new Set<string>();
  const out: string[] = [];
  for (const lines of split) {
    const edges = new Set(edge(lines));
    const kept = lines.filter((l) => l && !pageNo.test(l) && !(edges.has(l) && furniture.has(l.replace(/\d+/g, "#"))));
    let para = "";
    const flush = () => {
      if (para) out.push(para);
      para = "";
    };
    for (const line of kept) {
      const startsBlock = /^([-•*▪●◦]|\d+[.)]|[a-z][.)]|#{1,4}\s|q\d*[:.)]|question\b|a:|ans(wer)?:)/i.test(line);
      const isQuestion = /\?$/.test(line) && line.length <= 200;
      const isHeading = line.length < 90 && !/[.,;:]$/.test(line) && (/^[A-Z0-9][^a-z]*$/.test(line) || /^(chapter|section|part|unit)\s+\w+/i.test(line) || /^\d+(\.\d+){0,3}\.?\s+[A-Z]/.test(line));
      if (!para) para = line;
      else if (para.endsWith("-") && /^[a-z]/.test(line)) para = para.slice(0, -1) + line; // hyphenated word
      else if (startsBlock || isQuestion || isHeading || /[.!?:]["')\]]?$/.test(para) || /\?$/.test(para)) {
        flush();
        para = line;
      } else para += ` ${line}`; // the line wrapped inside a paragraph
      if (isQuestion || isHeading) flush();
    }
    flush();
    out.push("");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function extractDocument(kind: UploadKind, buf: Buffer): Promise<{ text: string; pages: number | null }> {
  switch (kind) {
    case "pdf": {
      const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(buf), { verbosity: 0 });
      const { text, totalPages } = await pdfText(pdf, { mergePages: false });
      const pages = Array.isArray(text) ? text : [text];
      return { text: cleanPdfPages(pages), pages: totalPages ?? pages.length };
    }
    case "docx": {
      const mammoth = await import("mammoth");
      const { value } = await mammoth.convertToHtml({ buffer: buf });
      return { text: docxHtmlToText(value), pages: null };
    }
    case "xlsx":
      return { text: await xlsxToText(buf), pages: null };
    case "pptx": {
      const text = await pptxToText(buf);
      return { text, pages: (text.match(/^## Slide /gm) ?? []).length || null };
    }
    case "html":
      return { text: htmlToText(buf.toString("utf8")), pages: null };
    default:
      return { text: buf.toString("utf8").replace(/^\uFEFF/, ""), pages: null };
  }
}

export const extractText = async (kind: UploadKind, buf: Buffer) => (await extractDocument(kind, buf)).text;

/**
 * A table → one passage per row, written as a sentence of "Column: value" pairs under a heading of the table
 * name + the row's first value, so "price of 2 BHK in Wakad" finds the row with those values.
 */
export function tableSections(rows: string[][], title: string): Section[] {
  const clean = rows.map((r) => r.map((c) => c.replace(/\s+/g, " ").trim())).filter((r) => r.some(Boolean));
  if (!clean.length) return [];
  // The header is the first row that has at least two filled cells (titles above a table are skipped).
  const hi = Math.max(0, clean.findIndex((r) => r.filter(Boolean).length >= 2));
  const header = clean[hi].map((h, i) => h || `Column ${i + 1}`);
  const above = clean.slice(0, hi).map((r) => r.filter(Boolean).join(" ")).join(" ").trim();
  const data = clean.slice(hi + 1);
  if (!data.length) return [{ heading: title, text: [above, header.join(", ")].filter(Boolean).join(". ") }];
  return data.map((r) => {
    const key = r.find(Boolean) ?? "";
    const pairs = header.map((h, i) => (r[i] ? `${h}: ${r[i]}` : "")).filter(Boolean);
    return { heading: key ? `${title} — ${key}`.slice(0, 300) : title, text: `${pairs.join("; ")}.` };
  });
}

/** Turn extracted content into sections (structure-aware for tables and JSON). */
export function toSections(kind: UploadKind, raw: string, title: string): Section[] {
  if (kind === "csv") return tableSections(parseCsv(raw), title);
  if (kind === "xlsx") {
    const blocks = raw.split(/^#### Sheet: (.*)$/m).slice(1);
    const out: Section[] = [];
    for (let i = 0; i < blocks.length; i += 2) {
      const name = blocks[i].trim();
      out.push(...tableSections(parseCsv(blocks[i + 1].trim()), blocks.length > 2 ? `${title} · ${name}` : title));
    }
    return out;
  }
  if (kind === "json") {
    try {
      const data = JSON.parse(raw) as unknown;
      const items = Array.isArray(data) ? data : [data];
      return items.map((item, i) => ({ heading: `${title} — item ${i + 1}`, text: flatten(item).join("\n") }));
    } catch {
      return sectionsFromText(raw, title);
    }
  }
  return sectionsFromText(raw, title);
}

function flatten(v: unknown, prefix = ""): string[] {
  if (v === null || v === undefined) return [];
  if (typeof v !== "object") return [`${prefix}${String(v)}`];
  if (Array.isArray(v)) return v.flatMap((x) => flatten(x, prefix));
  return Object.entries(v as Record<string, unknown>).flatMap(([k, x]) =>
    typeof x === "object" && x !== null ? flatten(x, `${prefix}${k} › `) : [`${prefix}${k}: ${String(x)}`],
  );
}

/** RFC-4180 CSV (quoted fields with commas, doubled quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
