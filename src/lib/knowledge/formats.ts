/**
 * Knowledge upload formats (no imports: safe to use in browser components for the file picker).
 * The file's extension decides the format; the type a browser reports is only a fallback.
 */
export const KNOWLEDGE_FORMATS = {
  pdf: "pdf", docx: "docx", txt: "txt", md: "md", markdown: "md", csv: "csv", json: "json",
  xlsx: "xlsx", pptx: "pptx", html: "html", htm: "html",
} as const;

export type UploadKind = (typeof KNOWLEDGE_FORMATS)[keyof typeof KNOWLEDGE_FORMATS];

/** For <input type="file" accept={KNOWLEDGE_ACCEPT}>. */
export const KNOWLEDGE_ACCEPT = Object.keys(KNOWLEDGE_FORMATS).map((e) => `.${e}`).join(",");

/** Human list for help texts. */
export const KNOWLEDGE_FORMAT_LABEL = "PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), web page (.html), CSV, JSON, TXT or Markdown";
