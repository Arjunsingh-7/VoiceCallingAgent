import "server-only";
import { prisma } from "../db";
import { requirePlatformAdmin } from "../auth/platform";
import { logOps } from "../ops";
import { countMap, rankWorkspaces, type WorkspaceActivity } from "./login-math";
import { monthStart } from "./queries";

/**
 * Sign-in and active-user metrics for the platform admin console.
 *
 * Privacy contract (enforced by review and by the `select`s below):
 *  - only COUNTS and workspace names leave this file — never a person's name, e-mail, password hash, IP,
 *    the audit `detail` (holds the IP) or `entityId` (holds the e-mail key of a failed sign-in);
 *  - no call, transcript, contact or recording table is read here;
 *  - the platform owner's own workspace is left out, so the numbers describe customers only.
 *
 * Reliability: every query is bounded (count/groupBy with take), they run in parallel, and any failure
 * returns zeros (`unavailable: true`) instead of breaking the admin console.
 */

const DAY = 86_400_000;
const TOP = 15;

export type LoginMetrics = {
  unavailable: boolean;
  totalUsers: number;
  activeAccounts: number;
  active24h: number;
  active7d: number;
  active30d: number;
  logins24h: number;
  loginsMonth: number;
  failedLogins24h: number;
  failedLoginsMonth: number;
  /** Failed sign-ins for e-mails that have no account (guessing / credential stuffing). */
  failedUnknown24h: number;
  topWorkspaces: WorkspaceActivity[];
};

export const EMPTY_LOGIN_METRICS: LoginMetrics = {
  unavailable: true, totalUsers: 0, activeAccounts: 0, active24h: 0, active7d: 0, active30d: 0,
  logins24h: 0, loginsMonth: 0, failedLogins24h: 0, failedLoginsMonth: 0, failedUnknown24h: 0, topWorkspaces: [],
};

/** Customer workspaces only (never the platform owner's). */
const customerOrg = { usePlatformKeys: false } as const;

/** Gated entry point for pages: checks the platform-owner session first, then reads. */
export async function getLoginMetrics(now = new Date()): Promise<LoginMetrics> {
  await requirePlatformAdmin();
  return loginMetricsData(now);
}

/** The read itself. Call only behind requirePlatformAdmin (getLoginMetrics does that). */
export async function loginMetricsData(now = new Date()): Promise<LoginMetrics> {
  try {
    return await collect(now);
  } catch (e) {
    await logOps("other", e, { level: "warn" });
    return EMPTY_LOGIN_METRICS;
  }
}

async function collect(now: Date): Promise<LoginMetrics> {
  const t = now.getTime();
  const d1 = new Date(t - DAY);
  const d7 = new Date(t - 7 * DAY);
  const d30 = new Date(t - 30 * DAY);
  const month = monthStart(now);

  const user = { organization: customerOrg };
  const okLogin = { action: "login", organization: customerOrg };
  // A failed sign-in for an unknown e-mail has no workspace: count it too (that is what an attack looks like).
  const failedLogin = { action: "login.failed", OR: [{ organizationId: null }, { organization: customerOrg }] };

  const [totalUsers, activeAccounts, active24h, active7d, active30d, logins24h, loginsMonth, failed24h, failedMonth, failedUnknown24h, topActive, topLogins] =
    await Promise.all([
      prisma.user.count({ where: user }),
      prisma.user.count({ where: { ...user, active: true } }),
      prisma.user.count({ where: { ...user, lastLoginAt: { gte: d1 } } }),
      prisma.user.count({ where: { ...user, lastLoginAt: { gte: d7 } } }),
      prisma.user.count({ where: { ...user, lastLoginAt: { gte: d30 } } }),
      prisma.auditLog.count({ where: { ...okLogin, at: { gte: d1 } } }),
      prisma.auditLog.count({ where: { ...okLogin, at: { gte: month } } }),
      prisma.auditLog.count({ where: { ...failedLogin, at: { gte: d1 } } }),
      prisma.auditLog.count({ where: { ...failedLogin, at: { gte: month } } }),
      prisma.auditLog.count({ where: { action: "login.failed", organizationId: null, at: { gte: d1 } } }),
      prisma.user.groupBy({
        by: ["organizationId"],
        where: { ...user, lastLoginAt: { gte: d7 } },
        _count: { _all: true },
        orderBy: { _count: { organizationId: "desc" } },
        take: TOP,
      }),
      prisma.auditLog.groupBy({
        by: ["organizationId"],
        where: { ...okLogin, at: { gte: d7 } },
        _count: { _all: true },
        orderBy: { _count: { organizationId: "desc" } },
        take: TOP,
      }),
    ]);

  const ids = [...new Set([...topActive.map((r) => r.organizationId), ...topLogins.map((r) => r.organizationId)])].filter(
    (id): id is number => typeof id === "number",
  );
  const topWorkspaces = ids.length ? await workspaceActivity(ids, d7) : [];

  return {
    unavailable: false,
    totalUsers, activeAccounts, active24h, active7d, active30d,
    logins24h, loginsMonth,
    failedLogins24h: failed24h, failedLoginsMonth: failedMonth, failedUnknown24h,
    topWorkspaces,
  };
}

/** Activity for at most 2×TOP workspaces: names and counts only. */
async function workspaceActivity(ids: number[], since: Date): Promise<WorkspaceActivity[]> {
  const inIds = { in: ids.slice(0, 2 * TOP) };
  const [orgs, totals, active, logins, failed] = await Promise.all([
    prisma.organization.findMany({ where: { id: inIds, ...customerOrg }, select: { id: true, name: true } }),
    prisma.user.groupBy({ by: ["organizationId"], where: { organizationId: inIds }, _count: { _all: true } }),
    prisma.user.groupBy({ by: ["organizationId"], where: { organizationId: inIds, lastLoginAt: { gte: since } }, _count: { _all: true } }),
    prisma.auditLog.groupBy({ by: ["organizationId"], where: { organizationId: inIds, action: "login", at: { gte: since } }, _count: { _all: true } }),
    prisma.auditLog.groupBy({ by: ["organizationId"], where: { organizationId: inIds, action: "login.failed", at: { gte: since } }, _count: { _all: true } }),
  ]);
  const [tm, am, lm, fm] = [countMap(totals), countMap(active), countMap(logins), countMap(failed)];
  return rankWorkspaces(
    orgs.map((o) => ({
      orgId: o.id,
      orgName: o.name,
      activeUsers7d: am.get(o.id) ?? 0,
      totalUsers: tm.get(o.id) ?? 0,
      loginCount7d: lm.get(o.id) ?? 0,
      failedLoginCount7d: fm.get(o.id) ?? 0,
    })),
    TOP,
  );
}

export type WorkspaceLoginSummary = { activeUsers7d: number; logins7d: number; failedLogins7d: number };

/** One workspace's last 7 days (counts only). Never throws: zeros on failure. */
export async function workspaceLoginSummary(orgId: number, now = new Date()): Promise<WorkspaceLoginSummary> {
  const since = new Date(now.getTime() - 7 * DAY);
  try {
    const [activeUsers7d, logins7d, failedLogins7d] = await Promise.all([
      prisma.user.count({ where: { organizationId: orgId, lastLoginAt: { gte: since } } }),
      prisma.auditLog.count({ where: { organizationId: orgId, action: "login", at: { gte: since } } }),
      prisma.auditLog.count({ where: { organizationId: orgId, action: "login.failed", at: { gte: since } } }),
    ]);
    return { activeUsers7d, logins7d, failedLogins7d };
  } catch (e) {
    await logOps("other", e, { orgId, level: "warn" });
    return { activeUsers7d: 0, logins7d: 0, failedLogins7d: 0 };
  }
}
