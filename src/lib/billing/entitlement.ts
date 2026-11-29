import "server-only";
import { prisma } from "../db";
import { entitlement, type Entitlement } from "./plans";

/** The workspace's current entitlement (trial / paid / expired) and its limits. */
export async function orgEntitlement(organizationId: number, now = new Date()): Promise<Entitlement> {
  const o = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { plan: true, subscriptionStatus: true, trialEndsAt: true, currentPeriodEnd: true, usePlatformKeys: true },
  });
  if (!o) return entitlement({ plan: "trial", subscriptionStatus: "expired", trialEndsAt: null, currentPeriodEnd: null }, now);
  return entitlement(o, now);
}

export class PlanRequiredError extends Error {}

/** Throws a friendly error when the workspace may not use the product (or a feature) right now. */
export async function requireEntitlement(organizationId: number, feature?: "integrations" | "intelligence") {
  const e = await orgEntitlement(organizationId);
  if (!e.active) throw new PlanRequiredError(e.message ?? "Choose a plan to continue.");
  if (feature && !e.limits[feature]) {
    throw new PlanRequiredError(feature === "integrations" ? "Google Sheets, n8n and the REST API are in the Growth and Pro plans." : "This feature is not in your plan.");
  }
  return e;
}
