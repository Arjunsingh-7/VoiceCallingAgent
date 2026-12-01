import "server-only";
import type { TenantDb } from "../tenant";
import { Bm25Index } from "./bm25";
import { chunkSections } from "./chunker";
import { KNOWLEDGE_FORMAT_LABEL, extractDocument, kindFromName, toSections, type UploadKind } from "./loaders";

/**
 * Knowledge base for the agent: uploaded documents → passages → keyword search (BM25, English/Hindi/Hinglish).
 * Each organization has its own documents. A document is shared by all the organization's agents, or belongs
 * to one agent only; each agent has its own in-memory index (shared + its own documents) and reaches it
 * through the `search_knowledge` tool.
 */

/** The part of an organization the knowledge code needs. */
export type KnowledgeOrg = { id: number; db: TenantDb };

export type KnowledgeHit = { title: string; heading: string | null; text: string; score: number; confidence: number };
type Item = { id: number; heading: string | null; topic: string | null; text: string; title: string; doc: number; n: number };
type Index = { bm25: Bm25Index<Item>; items: Item[] };

/**
 * A long section is split into several passages that share its heading. Only the first one is indexed with
 * the heading (that is where the answer starts); the others are found by their own words. Every passage
 * still shows its section as `topic`.
 */
export function withTopics<T extends { doc: number; heading: string | null }>(rows: T[]): (Omit<T, "heading"> & { heading: string | null; topic: string | null })[] {
  let prev: { doc: number; heading: string | null } | null = null;
  return rows.map((r) => {
    const continuation = prev !== null && prev.doc === r.doc && prev.heading === r.heading && r.heading !== null;
    prev = { doc: r.doc, heading: r.heading };
    return { ...r, topic: r.heading, heading: continuation ? null : r.heading };
  });
}
const caches = new Map<string, { key: string; checkedAt: number; index: Index }>();
/** How often (ms) to check whether documents changed. The check is one tiny query; rebuilding only on change. */
const CHECK_EVERY = 5_000;

export function invalidateKnowledge(orgId: number) {
  for (const k of caches.keys()) if (k.startsWith(`${orgId}:`)) caches.delete(k);
}

/**
 * Documents one agent may use: shared ones (no agent) and its own. No agent given: shared ones only.
 * `ownOnly` (website demo agents): only the agent's own documents, so an example business never reads the
 * platform owner's shared documents.
 */
export const docsFor = (agentId?: number | null, ownOnly = false) =>
  ownOnly && agentId
    ? { status: "ACTIVE" as const, agentId }
    : { status: "ACTIVE" as const, OR: [{ agentId: null }, ...(agentId ? [{ agentId }] : [])] };

async function index(org: KnowledgeOrg, agentId?: number | null, ownOnly = false) {
  const cacheKey = `${org.id}:${agentId ?? 0}${ownOnly ? ":own" : ""}`;
  const cached = caches.get(cacheKey);
  if (cached && Date.now() - cached.checkedAt < CHECK_EVERY) return cached.index;
  const where = docsFor(agentId, ownOnly);
  // Fingerprint of the active knowledge: number of passages + newest passage id + active document ids.
  const [agg, docs] = await Promise.all([
    org.db.knowledgeChunk.aggregate({ where: { document: where }, _count: true, _max: { id: true } }),
    org.db.knowledgeDocument.findMany({ where, select: { id: true }, orderBy: { id: "asc" } }),
  ]);
  const key = `${agg._count}:${agg._max.id ?? 0}:${docs.map((d) => d.id).join(",")}`;
  if (cached && cached.key === key) {
    cached.checkedAt = Date.now();
    return cached.index;
  }
  const rows = await org.db.knowledgeChunk.findMany({
    where: { document: where },
    select: { id: true, documentId: true, position: true, heading: true, text: true, document: { select: { title: true } } },
    orderBy: [{ documentId: "asc" }, { position: "asc" }],
  });
  const items: Item[] = withTopics(rows.map((r) => ({ id: r.id, doc: r.documentId, heading: r.heading, text: r.text, title: r.document.title }))).map((r, n) => ({ ...r, n }));
  const idx: Index = { bm25: new Bm25Index<Item>(items), items };
  if (caches.size > 200) caches.clear();
  caches.set(cacheKey, { key, checkedAt: Date.now(), index: idx });
  return idx;
}

/** Below this share of the question's meaningful words, a passage is not an answer. */
export const KNOWLEDGE_MIN_CONFIDENCE = 0.5;

/** Passage text for the agent: whole sentences, at most ~900 characters. */
export function answerText(text: string, max = 900) {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "), cut.lastIndexOf("। "));
  return end > max * 0.5 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/**
 * Joins two consecutive passages of one section. Consecutive passages share one sentence (the chunker's
 * overlap), which is not repeated.
 */
export function joinPassages(a: string, b: string): string {
  const x = a.trim();
  const y = b.trim();
  for (let n = Math.min(x.length, y.length, 400); n >= 20; n--) if (x.endsWith(y.slice(0, n))) return `${x}${y.slice(n)}`;
  return `${x} ${y}`;
}

/**
 * The answer around a hit: a passage that continues a section gets the start of that section, and a short
 * passage gets the next one of the same section, so the agent reads the whole answer (up to ~900 characters).
 */
export function withContext(items: { doc: number; topic: string | null; text: string }[], n: number, max = 900): string {
  const hit = items[n];
  let text = hit.text;
  const same = (i: number) => i >= 0 && i < items.length && items[i].doc === hit.doc && items[i].topic !== null && items[i].topic === hit.topic;
  if (same(n - 1) && text.length < max) text = joinPassages(items[n - 1].text, text);
  if (same(n + 1) && text.length < max * 0.6) text = joinPassages(text, items[n + 1].text);
  return text;
}

export async function searchKnowledge(org: KnowledgeOrg, question: string, limit = 3, agentId?: number | null, ownOnly = false): Promise<KnowledgeHit[]> {
  const idx = await index(org, agentId, ownOnly);
  return idx.bm25.search(question, limit).map((h) => ({
    title: h.item.title,
    heading: h.item.topic ?? null,
    text: withContext(idx.items, h.item.n),
    score: h.score,
    confidence: h.matched,
  }));
}

/**
 * Small knowledge bases go straight into the agent's instructions: when the agent's active documents (shared +
 * its own) are at most `maxChars` of text, they are returned as "## Title" / "### Section" blocks; otherwise
 * null (the agent then uses search_knowledge only). Reading everything lets the AI answer reworded questions.
 */
export async function knowledgeDigest(org: KnowledgeOrg, agentId?: number | null, maxChars = 12_000, ownOnly = false): Promise<string | null> {
  const where = docsFor(agentId, ownOnly);
  const agg = await org.db.knowledgeDocument.aggregate({ where, _sum: { chars: true }, _count: true });
  if (!agg._count) return null;
  // Cheap guard before loading passages (chars = extracted text length at upload).
  if ((agg._sum.chars ?? 0) > maxChars * 1.5) return null;
  const rows = await org.db.knowledgeChunk.findMany({
    where: { document: where },
    select: { documentId: true, heading: true, text: true, document: { select: { title: true } } },
    orderBy: [{ documentId: "asc" }, { position: "asc" }],
  });
  // Group passages into sections (consecutive passages with the same heading in one document).
  const sections: { doc: number; title: string; heading: string | null; text: string }[] = [];
  for (const r of rows) {
    const last = sections[sections.length - 1];
    if (last && last.doc === r.documentId && last.heading === r.heading) last.text = joinPassages(last.text, r.text);
    else sections.push({ doc: r.documentId, title: r.document.title, heading: r.heading, text: r.text.replace(/\s+/g, " ").trim() });
  }
  const blocks: string[] = [];
  sections.forEach((x, i) => {
    if (i === 0 || sections[i - 1].doc !== x.doc) blocks.push(`## ${x.title}`);
    blocks.push(x.heading && x.heading !== x.title ? `### ${x.heading}\n${x.text}` : x.text);
  });
  const out = blocks.join("\n\n");
  return out.length <= maxChars ? out : null;
}

/** Passages ready to store (the same rules for every format). */
export function prepareChunks(kind: UploadKind, text: string, title: string) {
  return chunkSections(toSections(kind, text, title)).map((c, i) => ({ position: i, heading: c.heading?.slice(0, 300) ?? null, text: c.text }));
}

export const MAX_TEXT = 3_000_000; // about 1,000 pages of text

export type KnowledgeQuality = {
  passages: number;
  headings: number;
  /** Section titles searched with their own words; `found` = how many came back in the top 3. */
  selfTest: { asked: number; found: number };
  warnings: string[];
};

/**
 * Upload check: can the agent find this document's own topics? Searches up to 20 of its section headings
 * (spread over the document) in an index of just this document and warns about scanned pages, long text
 * without headings and repeated content. Pure and fast (a few ms for 100 pages).
 */
export function checkQuality(chunks: { heading: string | null; text: string }[], opts: { title: string; chars: number; pages?: number | null }): KnowledgeQuality {
  const items = withTopics(chunks.map((c, i) => ({ id: i, doc: 0, heading: c.heading, text: c.text })));
  const bm25 = new Bm25Index(items);
  const title = opts.title.trim();
  const topics = [...new Set(chunks.map((c) => c.heading).filter((h): h is string => Boolean(h && h.trim() !== title && h.length >= 4)))];
  const step = Math.max(1, topics.length / 20);
  const sample = Array.from({ length: Math.min(20, topics.length) }, (_, i) => topics[Math.floor(i * step)]);
  let found = 0;
  for (const h of sample) {
    const q = h.replace(new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*(·[^—]*)?—\\s*`), "").replace(/^slide \d+:\s*/i, "");
    if (bm25.search(q, 3).some((r) => r.item.topic === h)) found++;
  }
  const warnings: string[] = [];
  if (opts.pages && opts.pages >= 2 && opts.chars / opts.pages < 150)
    warnings.push("Some pages have little or no text. If they are scanned images, the agent cannot read them: upload a PDF with selectable text, or paste the text.");
  if (opts.chars > 15_000 && topics.length < 3)
    warnings.push("Long text without headings. Answers are most accurate with a heading per topic, e.g. one \"## question\" per answer.");
  const seen = new Map<string, number>();
  for (const c of chunks) {
    const k = c.text.toLowerCase().replace(/\W+/g, " ").trim();
    if (k.length > 40) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const repeated = [...seen.values()].filter((n) => n > 1).reduce((a, n) => a + n - 1, 0);
  if (repeated >= 3 || (chunks.length >= 10 && repeated / chunks.length > 0.1)) warnings.push(`${repeated} passages repeat the same text. Remove duplicates so answers stay consistent.`);
  if (sample.length >= 5 && found / sample.length < 0.7)
    warnings.push(`Only ${found} of ${sample.length} topics could be found by their own title. Clearer headings (one per topic) help the agent find answers.`);
  return { passages: chunks.length, headings: topics.length, selfTest: { asked: sample.length, found }, warnings };
}

export async function ingestText(org: KnowledgeOrg, input: { title: string; category: string; text: string; fileName?: string; userId?: number; kind?: UploadKind | null; pages?: number | null; agentId?: number | null }) {
  const text = input.text.slice(0, MAX_TEXT);
  const chunks = prepareChunks(input.kind ?? "txt", text, input.title);
  if (!chunks.length) throw new Error("No readable text found. Scanned PDFs (photos of pages) cannot be read: use a PDF with selectable text.");
  const doc = await org.db.knowledgeDocument.create({
    data: { title: input.title, category: input.category, fileName: input.fileName, uploadedById: input.userId, pages: input.pages ?? null, chars: text.length, agentId: input.agentId ?? null } as never,
  });
  // Large documents: insert in batches (one round trip per 500 passages). All or nothing.
  try {
    for (let i = 0; i < chunks.length; i += 500) {
      await org.db.knowledgeChunk.createMany({ data: chunks.slice(i, i + 500).map((c) => ({ ...c, documentId: doc.id })) as never });
    }
  } catch (e) {
    await org.db.knowledgeDocument.delete({ where: { id: doc.id } }).catch(() => undefined);
    throw e;
  }
  invalidateKnowledge(org.id);
  const quality = checkQuality(chunks, { title: input.title, chars: text.length, pages: input.pages });
  // Same opening passage as another active document of this workspace → probably uploaded twice.
  const copy = await org.db.knowledgeChunk
    .findFirst({ where: { position: 0, text: chunks[0].text, documentId: { not: doc.id }, document: { status: "ACTIVE" } }, select: { document: { select: { title: true } } } })
    .catch(() => null);
  if (copy) quality.warnings.unshift(`This looks like a copy of "${copy.document.title}", which is already in the knowledge base.`);
  return { ...doc, _count: { chunks: chunks.length }, quality };
}

export async function ingestFile(org: KnowledgeOrg, file: File, meta: { title: string; category: string; userId?: number; agentId?: number | null }) {
  const kind = kindFromName(file.name, file.type);
  if (!kind) throw new Error(`Unsupported file. Use ${KNOWLEDGE_FORMAT_LABEL}.`);
  const { text, pages } = await extractDocument(kind, Buffer.from(await file.arrayBuffer()));
  return ingestText(org, { ...meta, text, fileName: file.name, kind, pages });
}
