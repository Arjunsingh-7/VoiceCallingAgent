/**
 * Pure helpers for the admin login metrics (unit-tested, no database, no personal data).
 */

/** "3 / 4 (75%)" — or "—" when there is nobody to divide by. */
export function activeRatio(active: number | null | undefined, total: number | null | undefined): string {
  const a = Math.max(0, Math.floor(Number(active) || 0));
  const t = Math.max(0, Math.floor(Number(total) || 0));
  if (t === 0) return "—";
  const pct = Math.round((Math.min(a, t) / t) * 100);
  return `${a} / ${t} (${pct}%)`;
}

/**
 * Failed sign-ins look like an attack or a broken login when they are many on their own, or clearly more
 * than the successful ones.
 */
export function failedLoginsElevated(failed24h: number | null | undefined, logins24h: number | null | undefined): boolean {
  const f = Math.max(0, Number(failed24h) || 0);
  const ok = Math.max(0, Number(logins24h) || 0);
  return f >= 25 || (f >= 5 && f > ok);
}

export type WorkspaceActivity = { orgId: number; orgName: string; activeUsers7d: number; totalUsers: number; loginCount7d: number; failedLoginCount7d: number };

/** Most active first: active people, then sign-ins; ties broken by id so the order never jumps. */
export function rankWorkspaces(rows: WorkspaceActivity[], take = 15): WorkspaceActivity[] {
  return rows
    .filter((r) => r.activeUsers7d > 0 || r.loginCount7d > 0 || r.failedLoginCount7d > 0)
    .sort((a, b) => b.activeUsers7d - a.activeUsers7d || b.loginCount7d - a.loginCount7d || a.orgId - b.orgId)
    .slice(0, Math.max(0, take));
}

/** groupBy rows → Map<orgId, count>, ignoring rows without a workspace. */
export function countMap(rows: { organizationId: number | null; _count: { _all: number } | number }[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const r of rows) {
    if (r.organizationId == null) continue;
    const n = typeof r._count === "number" ? r._count : r._count?._all;
    m.set(r.organizationId, Number(n) || 0);
  }
  return m;
}
