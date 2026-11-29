"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/guard";
import { applySubscription, BillingError } from "@/lib/billing/apply";
import { PAID_PLAN_IDS } from "@/lib/billing/plans";
import { planFromProviderId, publicBillingConfig, razorpayKeys } from "@/lib/billing/provider-config";
import { cancelRazorpaySubscription, createRazorpaySubscription, fetchRazorpaySubscription } from "@/lib/billing/razorpay";
import { verifyRazorpayPayment } from "@/lib/billing/signatures";
import { razorpayNote, razorpaySubscriptionUpdate } from "@/lib/billing/status";
import { createStripeCheckout, createStripePortal } from "@/lib/billing/stripe";
import { prisma } from "@/lib/db";
import { hit } from "@/lib/rate-limit";
import { ADMINS } from "@/lib/roles";

export type BillingResult = { ok?: string; error?: string };

const Choice = z.object({ plan: z.enum(PAID_PLAN_IDS), cycle: z.enum(["monthly", "yearly"]) });
const message = (e: unknown) => (e instanceof BillingError ? e.message : "Something went wrong. Please try again.");

/** Rate limit per admin (requireUser runs outside try/catch: its redirect to sign-in must not be swallowed). */
function limit(userId: number) {
  if (!hit(`billing:${userId}`, 20, 10 * 60_000).ok) throw new BillingError("Too many attempts. Please wait a few minutes.");
}

// ------------------------------------------------------------------ Razorpay

export type RazorpayStart = { subscriptionId: string; keyId: string; name: string; email: string; description: string } | { error: string };

/** Creates a Razorpay subscription for this workspace; the browser then opens Razorpay Checkout with it. */
export async function startRazorpay(input: { plan: string; cycle: string }): Promise<RazorpayStart> {
  const user = await requireUser(ADMINS);
  try {
    limit(user.id);
    const c = Choice.safeParse(input);
    if (!c.success) return { error: "Choose a plan." };
    const cfg = publicBillingConfig();
    if (!cfg.razorpay.enabled || !cfg.razorpay.plans[c.data.plan][c.data.cycle]) return { error: "This plan is not available with Razorpay yet." };
    const sub = await createRazorpaySubscription(user.orgId, c.data.plan, c.data.cycle);
    await audit(user.orgId, user.id, "billing.checkout_started", "Subscription", sub.id, { provider: "razorpay", ...c.data });
    return { subscriptionId: sub.id, keyId: razorpayKeys().keyId!, name: user.orgName, email: user.email, description: `MultiVoice ${c.data.plan} (${c.data.cycle})` };
  } catch (e) {
    return { error: message(e) };
  }
}

/**
 * Razorpay Checkout returned a payment: check its signature, then ask Razorpay for the subscription (the
 * plan and status come from Razorpay, not from the browser) and activate the workspace.
 */
export async function verifyRazorpay(input: { razorpay_payment_id?: string; razorpay_subscription_id?: string; razorpay_signature?: string }): Promise<BillingResult> {
  const user = await requireUser(ADMINS);
  try {
    limit(user.id);
    const paymentId = String(input.razorpay_payment_id ?? "").slice(0, 60);
    const subId = String(input.razorpay_subscription_id ?? "").slice(0, 60);
    if (!verifyRazorpayPayment(paymentId, subId, String(input.razorpay_signature ?? "").slice(0, 200), razorpayKeys().keySecret)) {
      await audit(user.orgId, user.id, "billing.verify_failed", "Subscription", subId, { provider: "razorpay" });
      return { error: "We could not verify this payment. If money was taken, it will be confirmed automatically in a few minutes." };
    }
    const sub = await fetchRazorpaySubscription(subId);
    if (razorpayNote(sub, "organizationId") !== String(user.orgId)) return { error: "This payment belongs to another workspace." };
    const mapped = planFromProviderId("razorpay", sub.plan_id);
    const update = razorpaySubscriptionUpdate(sub);
    if (!mapped || !update) return { error: "Payment received; waiting for Razorpay to confirm the subscription. This page updates automatically." };
    await applySubscription(user.orgId, { provider: "razorpay", plan: mapped.plan, cycle: mapped.cycle, update, subscriptionId: sub.id, customerId: sub.customer_id ?? null }, "razorpay:checkout");
    revalidatePath("/app", "layout");
    return update.status === "active" ? { ok: "Payment confirmed — your plan is active." } : { error: "Payment received; Razorpay has not activated the subscription yet. This page updates automatically." };
  } catch (e) {
    return { error: message(e) };
  }
}

export async function cancelSubscription(): Promise<BillingResult> {
  const user = await requireUser(ADMINS);
  try {
    limit(user.id);
    const org = await prisma.organization.findUnique({ where: { id: user.orgId }, select: { billingProvider: true, billingSubscriptionId: true, subscriptionStatus: true } });
    if (!org?.billingSubscriptionId || org.subscriptionStatus !== "active") return { error: "There is no active subscription to cancel." };
    if (org.billingProvider !== "razorpay") return { error: "Manage Stripe subscriptions with “Manage billing”." };
    const sub = await cancelRazorpaySubscription(org.billingSubscriptionId);
    const end = sub.current_end ? new Date(sub.current_end * 1000) : null;
    await applySubscription(user.orgId, { provider: "razorpay", plan: null, cycle: null, update: { status: "canceled", periodEnd: end }, subscriptionId: org.billingSubscriptionId }, "razorpay:cancel");
    await audit(user.orgId, user.id, "billing.cancel_requested", "Subscription", org.billingSubscriptionId);
    revalidatePath("/app", "layout");
    return { ok: end ? `Cancelled. Your plan stays active until ${end.toLocaleDateString("en-IN")}.` : "Cancelled. Your plan stays active until the end of the paid period." };
  } catch (e) {
    return { error: message(e) };
  }
}

// ------------------------------------------------------------------ Stripe

/** Stripe Checkout (hosted page). The plan is activated by Stripe's signed webhook, not by this redirect. */
export async function startStripe(fd: FormData) {
  let url: string;
  const user = await requireUser(ADMINS);
  try {
    limit(user.id);
    const c = Choice.safeParse({ plan: fd.get("plan"), cycle: fd.get("cycle") });
    if (!c.success) throw new BillingError("Choose a plan.");
    const cfg = publicBillingConfig();
    if (!cfg.stripe.enabled || !cfg.stripe.plans[c.data.plan][c.data.cycle]) throw new BillingError("This plan is not available with Stripe yet.");
    const org = await prisma.organization.findUnique({ where: { id: user.orgId }, select: { billingCustomerId: true, billingProvider: true } });
    const session = await createStripeCheckout({ orgId: user.orgId, plan: c.data.plan, cycle: c.data.cycle, email: user.email, customerId: org?.billingProvider === "stripe" ? org.billingCustomerId : null });
    await audit(user.orgId, user.id, "billing.checkout_started", "CheckoutSession", session.id, { provider: "stripe", ...c.data });
    url = session.url;
  } catch (e) {
    redirect(`/app/billing?error=${encodeURIComponent(message(e))}`);
  }
  redirect(url);
}

export async function openStripePortal() {
  let url: string;
  const user = await requireUser(ADMINS);
  try {
    limit(user.id);
    const org = await prisma.organization.findUnique({ where: { id: user.orgId }, select: { billingCustomerId: true, billingProvider: true } });
    if (org?.billingProvider !== "stripe" || !org.billingCustomerId) throw new BillingError("No Stripe subscription found for this workspace.");
    url = (await createStripePortal(org.billingCustomerId)).url;
  } catch (e) {
    redirect(`/app/billing?error=${encodeURIComponent(message(e))}`);
  }
  redirect(url);
}
