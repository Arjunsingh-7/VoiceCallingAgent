import "server-only";
import { cache } from "react";
import { prisma } from "../db";
import { platformConfig } from "../wallet";
import { entitlement, type Entitlement } from "./plans";

const entitlementOrg = cache((organizationId: number) =>
  prisma.organization.findUnique({
    where: { id: organizationId },
    select: { plan: true, subscriptionStatus: true, trialEndsAt: true, currentPeriodEnd: true, usePlatformKeys: true, walletPaise: true, creditLimitPaise: true, ratePaisePerMin: true },
  }),
);

/**
 * The workspace's current entitlement. Wallet model: every feature is included and the workspace may call
 * while its prepaid balance covers at least one billing step (see lib/wallet.ts).
 */
export const orgEntitlement = cache(async (organizationId: number, now = new Date()): Promise<Entitlement> => {
  const [o, cfg] = await Promise.all([entitlementOrg(organizationId), platformConfig()]);
  if (!o) return entitlement({ plan: "trial", subscriptionStatus: "expired", trialEndsAt: null, currentPeriodEnd: null }, now);
  const rate = o.ratePaisePerMin ?? cfg.defaultRatePaise;
  return entitlement({ ...o, lowBalancePaise: cfg.lowBalancePaise, minCallPaise: Math.ceil((rate * Math.max(1, cfg.billingStepSeconds)) / 60) }, now);
});

export class PlanRequiredError extends Error {}

/** Throws a friendly error when the workspace may not use the product (or a feature) right now. */
export async function requireEntitlement(organizationId: number, feature?: "integrations" | "intelligence" | "calls") {
  const e = await orgEntitlement(organizationId);
  if (!e.active) throw new PlanRequiredError(e.message ?? "Recharge your wallet to continue.");
  if (feature === "calls") {
    if (!(e.canCall ?? e.active)) throw new PlanRequiredError(e.message ?? "Recharge your wallet to make calls.");
    return e;
  }
  if (feature && !e.limits[feature]) {
    throw new PlanRequiredError(feature === "integrations" ? "Google Sheets, n8n and the REST API are in the Growth and Pro plans." : "This feature is not in your plan.");
  }
  return e;
}

/** May the workspace place or take calls right now? */
export const callsAllowed = (e: Entitlement) => e.canCall ?? e.active;
