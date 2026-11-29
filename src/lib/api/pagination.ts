/** `?page=&pageSize=` (pageSize max 100) → Prisma skip/take, and the list response shape. */
export type Page = { page: number; pageSize: number; skip: number; take: number };

export function pageParams(url: URL | URLSearchParams, defaults = { pageSize: 25 }): Page {
  const sp = url instanceof URL ? url.searchParams : url;
  const page = Math.max(1, Math.min(10_000, Math.floor(Number(sp.get("page")) || 1)));
  const pageSize = Math.max(1, Math.min(100, Math.floor(Number(sp.get("pageSize")) || defaults.pageSize)));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export const paged = <T>(data: T[], p: Page, total: number) => ({ data, page: p.page, pageSize: p.pageSize, total, pages: Math.max(1, Math.ceil(total / p.pageSize)) });
