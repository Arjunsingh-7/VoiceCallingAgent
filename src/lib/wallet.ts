import "server-only";
import { Prisma } from "@prisma/client";
import { cache } from "react";
import { prisma } from "./db";
import { sendEmail, emailConfigured } from "./email";
import { siteUrl } from "./site";
import { fetchVapiCall } from "./vapi-call-fetch";
import { readReport } from "./call-logic";
import { billableSeconds, chargePaise, formatPaise, maxCallSeconds, minutesLeft, spendablePaise } from "./wallet-math";
import type { Org } from "./org";

/**
 * Prepaid wallet. Every workspace (except the platform owner's own) pays per billed minute from its balance:
 *  - recharges and admin adjustments add money (creditWallet, idempotent per payment reference);
 *  - each finished call subtracts once (chargeCall, idempotent per call), using the duration Vapi itself
 *    reports, never a number sent by the browser;
 *  - new calls start only while the balance covers at least one billing step, and are capped to the
 *    length the balance pays for (callAllowance).
 */

export type PlatformConfigRow = Awaited<ReturnType<typeof loadConfig>>;

const loadConfig = async () => {
  const existing = await prisma.platformConfig.findUnique({ where: { id: 1 } });
  if (existing) return existing;
  return prisma.platformConfig.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
};

/** Platform pricing settings (one row), read once per request. */
export const platformConfig = cache(loadConfig);

type WalletOrg = { id: number; usePlatformKeys: boolean; walletPaise: number; ratePaisePerMin: number | null; creditLimitPaise: number };

const walletOrg = cache(async (orgId: number): Promise<WalletOrg | null> => {
  return prisma.organization.findUnique({ where: { id: orgId }, select: { id: true, usePlatformKeys: true, walletPaise: true, ratePaisePerMin: true, creditLimitPaise: true } });
});

export const rateFor = (o: Pick<WalletOrg, "ratePaisePerMin">, cfg: Pick<PlatformConfigRow, "defaultRatePaise">) => o.ratePaisePerMin ?? cfg.defaultRatePaise;

export type WalletSummary = {
  balancePaise: number;
  creditLimitPaise: number;
  ratePaisePerMin: number;
  stepSeconds: number;
  minutesLeft: number | null;
  lowBalancePaise: number;
  low: boolean;
  empty: boolean;
  /** The platform owner's own workspace is never billed. */
  unbilled: boolean;
};

export async function walletSummary(orgId: number): Promise<WalletSummary | null> {
  const [o, cfg] = await Promise.all([walletOrg(orgId), platformConfig()]);
  if (!o) return null;
  const rate = rateFor(o, cfg);
  const spendable = spendablePaise(o.walletPaise, o.creditLimitPaise);
  return {
    balancePaise: o.walletPaise,
    creditLimitPaise: o.creditLimitPaise,
    ratePaisePerMin: rate,
    stepSeconds: cfg.billingStepSeconds,
    minutesLeft: o.usePlatformKeys ? null : minutesLeft(o.walletPaise, o.creditLimitPaise, rate),
    lowBalancePaise: cfg.lowBalancePaise,
    low: !o.usePlatformKeys && o.walletPaise < cfg.lowBalancePaise,
    empty: !o.usePlatformKeys && spendable < Math.ceil((rate * Math.max(1, cfg.billingStepSeconds)) / 60),
    unbilled: o.usePlatformKeys,
  };
}

export type Allowance = { ok: true; maxSeconds: number } | { ok: false; message: string };

/** May a new call start now, and for how long at most? `capSec` is the agent's own maximum. */
export async function callAllowance(orgId: number, capSec: number, opts: { test?: boolean } = {}): Promise<Allowance> {
  const [o, cfg] = await Promise.all([walletOrg(orgId), platformConfig()]);
  if (!o) return { ok: false, message: "Workspace not found." };
  if (o.usePlatformKeys || (opts.test && !cfg.billTestCalls)) return { ok: true, maxSeconds: capSec };
  const max = maxCallSeconds(o.walletPaise, o.creditLimitPaise, rateFor(o, cfg), cfg.billingStepSeconds, capSec);
  if (max <= 0) return { ok: false, message: `Your wallet balance is ${formatPaise(o.walletPaise)}. Recharge your wallet to make calls.` };
  return { ok: true, maxSeconds: max };
}

export type CreditInput = {
  kind: "recharge" | "adjustment" | "bonus" | "refund";
  /** + adds money, − removes money (adjustments only). */
  amountPaise: number;
  /** Unique: a payment id is credited once even if the webhook and the browser both report it. */
  reference?: string | null;
  note?: string | null;
  createdById?: number | null;
};

/** Add (or, for an adjustment, remove) money. Returns the new balance; `duplicate` when already credited. */
export async function creditWallet(orgId: number, input: CreditInput): Promise<{ balancePaise: number; duplicate: boolean }> {
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise === 0) throw new Error("Amount must be a whole number of paise, not zero.");
  if (input.kind !== "adjustment" && input.amountPaise < 0) throw new Error("Only an adjustment can remove money.");
  try {
    return await prisma.$transaction(async (tx) => {
      const o = await tx.organization.update({ where: { id: orgId }, data: { walletPaise: { increment: input.amountPaise }, ...(input.amountPaise > 0 ? { lowBalanceNotifiedAt: null } : {}) }, select: { walletPaise: true } });
      await tx.walletTransaction.create({
        data: {
          organizationId: orgId, kind: input.kind, amountPaise: input.amountPaise, balanceAfterPaise: o.walletPaise,
          reference: input.reference?.slice(0, 120) || null, note: input.note?.slice(0, 300) || null, createdById: input.createdById ?? null,
        },
      });
      return { balancePaise: o.walletPaise, duplicate: false };
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const o = await walletOrg(orgId);
      return { balancePaise: o?.walletPaise ?? 0, duplicate: true };
    }
    throw e;
  }
}

/**
 * Charge a finished call once. The billed length comes from Vapi's own record of the call (start and end
 * time); a call Vapi still reports as running is left for later. Returns the amount charged (paise), or null
 * when nothing was charged now (not finished yet, already charged).
 */
export async function chargeCall(org: Org, callId: number): Promise<number | null> {
  const call = await prisma.call.findFirst({
    where: { id: callId, organizationId: org.id },
    select: { id: true, provider: true, externalId: true, durationSec: true, isTest: true, endedAt: true, billedPaise: true },
  });
  if (!call || call.billedPaise !== null || !call.endedAt) return null;
  const [o, cfg] = await Promise.all([walletOrg(org.id), platformConfig()]);
  if (!o) return null;

  let seconds = call.durationSec ?? 0;
  if (call.provider === "vapi" && call.externalId) {
    const remote = await fetchVapiCall(org, call.externalId);
    if (remote) {
      if (remote.status && remote.status !== "ended") return null;
      const r = readReport(remote);
      if (r.durationSec !== null) seconds = r.durationSec;
    }
  }
  const free = o.usePlatformKeys || (call.isTest && !cfg.billTestCalls);
  const billed = free ? 0 : billableSeconds(seconds, cfg.billingStepSeconds);
  const rate = rateFor(o, cfg);
  const amount = free ? 0 : chargePaise(billed, rate);

  try {
    const balance = await prisma.$transaction(async (tx) => {
      // Claim the call first: a second charge attempt (webhook + sync + reconcile) stops here.
      const claimed = await tx.call.updateMany({ where: { id: call.id, billedPaise: null }, data: { billedPaise: amount, billedSeconds: billed } });
      if (claimed.count !== 1) return null;
      if (amount === 0) return undefined;
      const updated = await tx.organization.update({ where: { id: org.id }, data: { walletPaise: { decrement: amount } }, select: { walletPaise: true } });
      await tx.walletTransaction.create({
        data: { organizationId: org.id, kind: "call", amountPaise: -amount, balanceAfterPaise: updated.walletPaise, callId: call.id, billedSeconds: billed, ratePaisePerMin: rate, note: call.isTest ? "Browser test call" : null },
      });
      return updated.walletPaise;
    });
    if (balance === null) return null;
    if (typeof balance === "number") await maybeWarnLowBalance(org.id, balance, cfg.lowBalancePaise);
    return amount;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  }
}

/** Email the workspace owners once when the balance drops below the warning level. */
async function maybeWarnLowBalance(orgId: number, balance: number, threshold: number) {
  if (balance >= threshold) return;
  const marked = await prisma.organization.updateMany({ where: { id: orgId, lowBalanceNotifiedAt: null }, data: { lowBalanceNotifiedAt: new Date() } });
  if (marked.count !== 1 || !emailConfigured()) return;
  const owners = await prisma.user.findMany({ where: { organizationId: orgId, role: "SUPER_ADMIN", active: true }, select: { email: true } });
  const text = `Your MultiVoice wallet balance is ${formatPaise(balance)}.\n\nCalls stop when the balance runs out. Recharge here: ${siteUrl()}/app/billing`;
  await Promise.all(owners.map((u) => sendEmail(u.email, "Low wallet balance — recharge to keep your AI agents calling", text).catch(() => false)));
}

/** Calls that ended but were never charged (webhook lost, server restarted): charged by the jobs tick. */
export async function chargeUnbilledCalls(limit = 50): Promise<number> {
  const rows = await prisma.call.findMany({
    where: { billedPaise: null, endedAt: { not: null, gte: new Date(Date.now() - 7 * 86_400_000), lte: new Date(Date.now() - 2 * 60_000) } },
    select: { id: true, organizationId: true },
    orderBy: { endedAt: "asc" },
    take: limit,
  });
  const { loadOrg } = await import("./org");
  let n = 0;
  for (const r of rows) {
    const org = await loadOrg(r.organizationId);
    if (org && (await chargeCall(org, r.id).catch(() => null)) !== null) n++;
  }
  return n;
}
