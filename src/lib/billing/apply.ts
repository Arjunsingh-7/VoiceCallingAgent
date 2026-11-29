import "server-only";
import { Prisma } from "@prisma/client";
import { audit } from "../audit";
import { prisma } from "../db";
import type { Cycle, PaidPlanId } from "./plans";
import type { ProviderId } from "./provider-config";
import type { SubscriptionUpdate } from "./status";

export class BillingError extends Error {}

export type BillingOrg = { id: number; billingSubscriptionId: string | null; billingProvider: string | null; plan: string; subscriptionStatus: string };

export const BILLING_ORG_SELECT = { id: true, billingSubscriptionId: true, billingProvider: true, plan: true, subscriptionStatus: true } as const;

/**
 * Write a verified subscription state to one organization (only called after a signature check or a
 * server-to-server fetch from the provider — never with data the browser sent).
 */
export async function applySubscription(
  orgId: number,
  input: { provider: ProviderId; plan: PaidPlanId | null; cycle: Cycle | null; update: SubscriptionUpdate; subscriptionId: string; customerId?: string | null },
  source: string,
) {
  const { update } = input;
  // An active plan always has an end date; if the provider did not send one yet, assume one billing cycle.
  const periodEnd =
    update.periodEnd ?? (update.status === "active" ? new Date(Date.now() + (input.cycle === "yearly" ? 366 : 31) * 86_400_000) : undefined);
  await prisma.organization.update({
    where: { id: orgId },
    data: {
      ...(input.plan ? { plan: input.plan } : {}),
      ...(input.cycle ? { billingCycle: input.cycle } : {}),
      subscriptionStatus: update.status,
      billingProvider: input.provider,
      billingSubscriptionId: input.subscriptionId,
      ...(input.customerId ? { billingCustomerId: input.customerId } : {}),
      ...(periodEnd ? { currentPeriodEnd: periodEnd } : {}),
    },
  });
  await audit(orgId, null, `billing.${update.status}`, "Subscription", input.subscriptionId, {
    provider: input.provider, plan: input.plan, cycle: input.cycle, periodEnd: periodEnd?.toISOString() ?? null, source,
  });
}

/** Webhook idempotency: has this provider event been handled already? */
export async function alreadyProcessed(provider: ProviderId, eventId: string) {
  return Boolean(await prisma.billingEvent.findUnique({ where: { provider_eventId: { provider, eventId } }, select: { id: true } }));
}

export async function markProcessed(provider: ProviderId, eventId: string, type: string, organizationId: number | null) {
  try {
    await prisma.billingEvent.create({ data: { provider, eventId: eventId.slice(0, 120), type: type.slice(0, 80), organizationId } });
  } catch (e) {
    // A concurrent delivery of the same event already recorded it.
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
  }
}

export async function orgBySubscription(subscriptionId: string | null | undefined): Promise<BillingOrg | null> {
  if (!subscriptionId) return null;
  return prisma.organization.findUnique({ where: { billingSubscriptionId: subscriptionId }, select: BILLING_ORG_SELECT });
}

export async function orgById(id: number | null): Promise<BillingOrg | null> {
  if (!id || !Number.isSafeInteger(id) || id <= 0) return null;
  return prisma.organization.findUnique({ where: { id }, select: BILLING_ORG_SELECT });
}
