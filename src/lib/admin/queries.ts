import "server-only";
import { prisma } from "../db";
import { platformConfig, rateFor } from "../wallet";
import { maskEmail } from "./privacy";

/**
 * Read models for the platform admin console. Cross-workspace on purpose (platform owner only); never
 * returns keys or encrypted settings.
 */

/** Start of the current month in India time (the platform bills in rupees). */
export function monthStart(now = new Date()): Date {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 330 * 60_000);
}

/** USD → INR rate for showing provider cost next to rupee revenue (server env USD_INR_RATE, else 85). */
export const usdInr = () => {
  const n = Number(process.env.USD_INR_RATE);
  return Number.isFinite(n) && n > 10 && n < 1000 ? n : 85;
};

const sum = (v: number | null | undefined) => v ?? 0;

export async function platformOverview() {
  const since = monthStart();
  const customer = { organization: { usePlatformKeys: false } };
  const [cfg, total, active, float, rechargeMonth, rechargeAll, chargesMonth, costMonth, lowOrgs, latest] = await Promise.all([
    platformConfig(),
    prisma.organization.count({ where: { usePlatformKeys: false } }),
    prisma.organization.count({ where: { usePlatformKeys: false, active: true } }),
    prisma.organization.aggregate({ where: { usePlatformKeys: false }, _sum: { walletPaise: true } }),
    prisma.walletTransaction.aggregate({ where: { kind: "recharge", createdAt: { gte: since } }, _sum: { amountPaise: true }, _count: true }),
    prisma.walletTransaction.aggregate({ where: { kind: "recharge" }, _sum: { amountPaise: true } }),
    prisma.walletTransaction.aggregate({ where: { kind: "call", createdAt: { gte: since } }, _sum: { amountPaise: true, billedSeconds: true }, _count: true }),
    prisma.call.aggregate({ where: { startedAt: { gte: since }, ...customer }, _sum: { costCents: true } }),
    prisma.organization.findMany({
      where: { usePlatformKeys: false, active: true },
      select: { id: true, name: true, walletPaise: true, creditLimitPaise: true },
      orderBy: { walletPaise: "asc" },
      take: 50,
    }),
    prisma.walletTransaction.findMany({
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { id: true, kind: true, amountPaise: true, balanceAfterPaise: true, note: true, createdAt: true, organization: { select: { id: true, name: true } } },
    }),
  ]);
  const chargesPaise = -sum(chargesMonth._sum.amountPaise);
  const costUsdCents = sum(costMonth._sum.costCents);
  const rate = usdInr();
  const costPaise = Math.round(costUsdCents * rate);
  return {
    since,
    workspaces: total,
    activeWorkspaces: active,
    floatPaise: sum(float._sum.walletPaise),
    rechargeMonthPaise: sum(rechargeMonth._sum.amountPaise),
    rechargeMonthCount: rechargeMonth._count,
    rechargeAllPaise: sum(rechargeAll._sum.amountPaise),
    chargesMonthPaise: chargesPaise,
    billedCallsMonth: chargesMonth._count,
    billedMinutesMonth: Math.round(sum(chargesMonth._sum.billedSeconds) / 60),
    providerCostUsdCents: costUsdCents,
    providerCostPaise: costPaise,
    usdInr: rate,
    marginPaise: chargesPaise - costPaise,
    lowBalance: lowOrgs.filter((o) => o.walletPaise < cfg.lowBalancePaise),
    lowBalancePaise: cfg.lowBalancePaise,
    latest,
  };
}

export const PAGE_SIZE = 50;

export async function listWorkspaces(q: string, page: number) {
  const since = monthStart();
  const term = q.trim().slice(0, 80);
  const where = term
    ? { OR: [{ name: { contains: term, mode: "insensitive" as const } }, { users: { some: { email: { contains: term, mode: "insensitive" as const } } } }] }
    : {};
  const [cfg, count, orgs] = await Promise.all([
    platformConfig(),
    prisma.organization.count({ where }),
    prisma.organization.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true, name: true, createdAt: true, active: true, usePlatformKeys: true, walletPaise: true, ratePaisePerMin: true, creditLimitPaise: true,
        users: { where: { role: "SUPER_ADMIN" }, orderBy: { id: "asc" }, take: 1, select: { email: true } },
      },
    }),
  ]);
  const usage = orgs.length
    ? await prisma.walletTransaction.groupBy({
        by: ["organizationId"],
        where: { kind: "call", createdAt: { gte: since }, organizationId: { in: orgs.map((o) => o.id) } },
        _sum: { amountPaise: true, billedSeconds: true },
      })
    : [];
  const byOrg = new Map(usage.map((u) => [u.organizationId, u._sum]));
  return {
    count,
    pages: Math.max(1, Math.ceil(count / PAGE_SIZE)),
    defaultRatePaise: cfg.defaultRatePaise,
    rows: orgs.map((o) => ({
      id: o.id,
      name: o.name,
      // Privacy: the platform owner sees a masked e-mail only.
      owner: o.users[0] ? maskEmail(o.users[0].email) : null,
      createdAt: o.createdAt,
      active: o.active,
      platform: o.usePlatformKeys,
      balancePaise: o.walletPaise,
      ratePaise: o.ratePaisePerMin,
      effectiveRatePaise: rateFor(o, cfg),
      creditLimitPaise: o.creditLimitPaise,
      minutesMonth: Math.round(sum(byOrg.get(o.id)?.billedSeconds) / 60),
      spendMonthPaise: -sum(byOrg.get(o.id)?.amountPaise),
    })),
  };
}

export const TX_PAGE_SIZE = 25;

export async function workspaceDetail(id: number, txPage: number) {
  const since = monthStart();
  const org = await prisma.organization.findUnique({
    where: { id },
    select: {
      id: true, name: true, industry: true, createdAt: true, active: true, usePlatformKeys: true, publicKey: true,
      walletPaise: true, ratePaisePerMin: true, creditLimitPaise: true, lowBalanceNotifiedAt: true,
    },
  });
  if (!org) return null;
  const [cfg, users, agents, numbers, txCount, transactions, usageMonth, usageAll, callsMonth] = await Promise.all([
    platformConfig(),
    // Members: role, e-mail (masked on the page) and last sign-in only — no names.
    prisma.user.findMany({ where: { organizationId: id }, orderBy: { id: "asc" }, select: { id: true, email: true, role: true, active: true, lastLoginAt: true } }),
    prisma.agent.findMany({
      where: { organizationId: id },
      orderBy: [{ isDefault: "desc" }, { id: "asc" }],
      select: { id: true, name: true, agentName: true, industry: true, active: true, isDefault: true, vapiAssistantId: true, llmProvider: true, llmModel: true, voiceProvider: true, voiceId: true },
    }),
    prisma.phoneNumber.findMany({
      where: { organizationId: id },
      orderBy: { createdAt: "asc" },
      select: { id: true, provider: true, number: true, label: true, carrier: true, agentId: true, status: true, lastError: true, createdAt: true },
    }),
    prisma.walletTransaction.count({ where: { organizationId: id } }),
    prisma.walletTransaction.findMany({
      where: { organizationId: id },
      orderBy: { createdAt: "desc" },
      skip: (txPage - 1) * TX_PAGE_SIZE,
      take: TX_PAGE_SIZE,
      select: { id: true, kind: true, amountPaise: true, balanceAfterPaise: true, callId: true, billedSeconds: true, ratePaisePerMin: true, reference: true, note: true, createdById: true, createdAt: true },
    }),
    prisma.walletTransaction.aggregate({ where: { organizationId: id, kind: "call", createdAt: { gte: since } }, _sum: { amountPaise: true, billedSeconds: true } }),
    prisma.walletTransaction.aggregate({ where: { organizationId: id, kind: "recharge" }, _sum: { amountPaise: true } }),
    prisma.call.aggregate({ where: { organizationId: id, startedAt: { gte: since } }, _count: true, _sum: { costCents: true } }),
  ]);
  return {
    org,
    cfg,
    effectiveRatePaise: rateFor(org, cfg),
    users: users.map((u) => ({ ...u, email: maskEmail(u.email) })),
    agents,
    numbers,
    transactions,
    txPages: Math.max(1, Math.ceil(txCount / TX_PAGE_SIZE)),
    spendMonthPaise: -sum(usageMonth._sum.amountPaise),
    minutesMonth: Math.round(sum(usageMonth._sum.billedSeconds) / 60),
    rechargedPaise: sum(usageAll._sum.amountPaise),
    callsMonth: callsMonth._count,
    providerCostUsdCents: sum(callsMonth._sum.costCents),
  };
}
