"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/guard";
import { BillingError } from "@/lib/billing/apply";
import { razorpayKeys } from "@/lib/billing/provider-config";
import { createRechargeOrder, creditFromPayment, razorpayReady, validateRecharge, verifyOrderSignature } from "@/lib/billing/razorpay-orders";
import { hit } from "@/lib/rate-limit";
import { ADMINS } from "@/lib/roles";
import { platformConfig, walletSummary } from "@/lib/wallet";
import { formatPaise, rupeesToPaise, withGst } from "@/lib/wallet-math";

/**
 * Wallet recharge. The amount is checked here, the Razorpay order is created here (with the wallet credit
 * and workspace id in its notes) and the payment is confirmed here against Razorpay itself — the browser
 * only opens Checkout with the order id.
 */

export type RechargeStart =
  | { orderId: string; keyId: string; amountPaise: number; currency: string; name: string; email: string; description: string }
  | { error: string };

export type RechargeResult = { ok?: string; error?: string; pending?: boolean };

const message = (e: unknown) => (e instanceof BillingError ? e.message : "Something went wrong. Please try again.");

/** Rate limit per admin (requireUser runs outside try/catch: its redirect to sign-in must not be swallowed). */
function limit(userId: number) {
  if (!hit(`recharge:${userId}`, 20, 10 * 60_000).ok) throw new BillingError("Too many attempts. Please wait a few minutes.");
}

export async function startRecharge(input: { rupees: string | number }): Promise<RechargeStart> {
  const user = await requireUser(ADMINS);
  try {
    limit(user.id);
    if (!razorpayReady()) return { error: "Online payment is being set up. Please contact support to recharge." };
    const [cfg, wallet] = await Promise.all([platformConfig(), walletSummary(user.orgId)]);
    if (!wallet) return { error: "Workspace not found." };
    if (wallet.unbilled) return { error: "This is the platform owner's workspace: it is never billed." };
    const checked = validateRecharge(rupeesToPaise(input.rupees), cfg.minRechargePaise);
    if (!checked.ok) return { error: checked.error };
    const payPaise = withGst(checked.creditPaise, cfg.gstPercent);
    const order = await createRechargeOrder({ orgId: user.orgId, creditPaise: checked.creditPaise, payPaise });
    await audit(user.orgId, user.id, "wallet.recharge_started", "Order", order.id, { creditPaise: checked.creditPaise, payPaise });
    return {
      orderId: order.id,
      keyId: razorpayKeys().keyId!,
      amountPaise: payPaise,
      currency: "INR",
      name: user.orgName,
      email: user.email,
      description: `Wallet recharge ${formatPaise(checked.creditPaise)}`,
    };
  } catch (e) {
    return { error: message(e) };
  }
}

/** Razorpay Checkout returned: check the signature, then credit from Razorpay's own record of the payment. */
export async function confirmRecharge(input: { razorpay_payment_id?: string; razorpay_order_id?: string; razorpay_signature?: string }): Promise<RechargeResult> {
  const user = await requireUser(ADMINS);
  try {
    limit(user.id);
    const paymentId = String(input.razorpay_payment_id ?? "").slice(0, 60);
    const orderId = String(input.razorpay_order_id ?? "").slice(0, 60);
    if (!verifyOrderSignature(orderId, paymentId, String(input.razorpay_signature ?? "").slice(0, 200), razorpayKeys().keySecret)) {
      await audit(user.orgId, user.id, "wallet.recharge_verify_failed", "Order", orderId);
      return { error: "We could not verify this payment. If money was taken, your wallet is credited automatically within a few minutes." };
    }
    const out = await creditFromPayment(paymentId, orderId);
    if (out.status === "pending") return { pending: true, ok: "Payment received — waiting for the bank to confirm. Your wallet is credited automatically." };
    if (out.status === "ignored") return { error: "This payment could not be applied to a wallet. Please contact support with the payment id." };
    if (out.orgId !== user.orgId) return { error: "This payment belongs to another workspace." };
    if (out.status === "credited") await audit(user.orgId, user.id, "wallet.recharged", "Payment", paymentId, { creditPaise: out.creditPaise });
    revalidatePath("/app", "layout");
    return { ok: `${formatPaise(out.creditPaise)} added. New balance: ${formatPaise(out.balancePaise)}.` };
  } catch (e) {
    return { error: message(e) };
  }
}
