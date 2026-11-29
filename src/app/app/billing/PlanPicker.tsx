"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, CreditCard, Loader2, Smartphone } from "lucide-react";
import type { Cycle, PaidPlanId } from "@/lib/billing/plans";
import { cn } from "@/lib/util";
import { startRazorpay, startStripe, verifyRazorpay } from "./actions";

export type PlanCard = {
  id: PaidPlanId;
  name: string;
  tagline: string;
  inr: Record<Cycle, string>;
  usd: Record<Cycle, string>;
  features: string[];
  popular?: boolean;
  razorpay: Record<Cycle, boolean>;
  stripe: Record<Cycle, boolean>;
};

type RazorpayHandlerResponse = { razorpay_payment_id?: string; razorpay_subscription_id?: string; razorpay_signature?: string };
type RazorpayInstance = { open(): void; on(event: string, cb: (r: { error?: { description?: string } }) => void): void };
type RazorpayCtor = new (opts: Record<string, unknown>) => RazorpayInstance;

/** Loads Razorpay Checkout only when someone pays (the page CSP allows checkout.razorpay.com). */
function loadRazorpay(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("Razorpay did not load.")));
    s.onerror = () => reject(new Error("Could not load Razorpay Checkout. Check your connection."));
    document.body.appendChild(s);
  });
}

export function PlanPicker({ plans, currentPlan, active, anyProvider }: { plans: PlanCard[]; currentPlan: string; active: boolean; anyProvider: boolean }) {
  const router = useRouter();
  const [cycle, setCycle] = useState<Cycle>("monthly");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [, start] = useTransition();

  async function payRazorpay(plan: PaidPlanId) {
    setMsg(null);
    setBusy(`rz-${plan}`);
    try {
      const res = await startRazorpay({ plan, cycle });
      if ("error" in res) {
        setBusy(null);
        return setMsg({ error: res.error });
      }
      const Razorpay = await loadRazorpay();
      const rz = new Razorpay({
        key: res.keyId,
        subscription_id: res.subscriptionId,
        name: "MultiVoice",
        description: res.description,
        prefill: { name: res.name, email: res.email },
        theme: { color: "#101418" },
        handler: (r: RazorpayHandlerResponse) => {
          setBusy(`rz-${plan}`);
          setMsg({ ok: "Payment received — confirming with Razorpay…" });
          start(async () => {
            const v = await verifyRazorpay(r);
            setMsg(v);
            setBusy(null);
            router.refresh();
          });
        },
        modal: { ondismiss: () => setBusy(null) },
      });
      rz.on("payment.failed", (r) => setMsg({ error: r.error?.description ?? "The payment failed. No money was taken; please try again." }));
      // The button stays busy while Checkout is open: closing it (ondismiss) or paying (handler) frees it.
      rz.open();
    } catch (e) {
      setBusy(null);
      setMsg({ error: e instanceof Error ? e.message : "Could not start the payment." });
    }
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label="Billing cycle" className="inline-flex rounded-lg border border-line bg-card p-1">
          {(["monthly", "yearly"] as const).map((c) => (
            <button key={c} type="button" role="radio" aria-checked={cycle === c} onClick={() => setCycle(c)}
              className={cn("rounded-md px-4 py-1.5 text-sm font-semibold transition-colors", cycle === c ? "bg-card-2 text-primary ring-1 ring-line" : "text-ink-2 hover:bg-subtle")}>
              {c === "monthly" ? "Monthly" : "Yearly · 2 months free"}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">Prices exclude GST where applicable. Cancel any time.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {plans.map((p) => {
          const current = active && currentPlan === p.id;
          const rz = p.razorpay[cycle];
          const st = p.stripe[cycle];
          return (
            <div key={p.id} className={cn("relative flex flex-col rounded-xl border bg-card p-5", p.popular ? "border-primary ring-2 ring-primary/15" : "border-line")}>
              {p.popular && <span className="absolute -top-3 left-5 rounded-md bg-primary px-2 py-0.5 text-xs font-semibold text-on-primary">Most popular</span>}
              <h3 className="text-base font-semibold text-ink">{p.name}</h3>
              <p className="text-sm text-muted">{p.tagline}</p>
              <p className="mt-4"><span className="text-3xl font-bold tracking-tight text-ink">{p.inr[cycle]}</span> <span className="text-sm text-muted">/ {cycle === "monthly" ? "month" : "year"}</span></p>
              <p className="text-xs text-muted">or {p.usd[cycle]} / {cycle === "monthly" ? "month" : "year"} by international card</p>
              <ul className="mt-4 flex-1 space-y-2 text-sm text-ink-2">
                {p.features.map((f) => <li key={f} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-primary" /> {f}</li>)}
              </ul>
              <div className="mt-5 space-y-2">
                {current ? (
                  <p className="rounded-lg bg-mint-50 px-3 py-2.5 text-center text-sm font-semibold text-primary-strong">Your current plan</p>
                ) : (
                  <>
                    {rz && (
                      <button type="button" className="btn w-full" disabled={busy !== null} onClick={() => void payRazorpay(p.id)}>
                        {busy === `rz-${p.id}` ? <Loader2 size={16} className="animate-spin" /> : <Smartphone size={16} />} Pay with UPI / card (Razorpay)
                      </button>
                    )}
                    {st && (
                      <form action={startStripe}>
                        <input type="hidden" name="plan" value={p.id} />
                        <input type="hidden" name="cycle" value={cycle} />
                        <button className={cn("btn w-full", rz && "btn-ghost")} disabled={busy !== null} onClick={() => setBusy(`st-${p.id}`)}>
                          {busy === `st-${p.id}` ? <Loader2 size={16} className="animate-spin" /> : <CreditCard size={16} />} Pay by card (Stripe, international)
                        </button>
                      </form>
                    )}
                    {!rz && !st && <p className="rounded-lg bg-subtle px-3 py-2.5 text-center text-xs text-muted">{anyProvider ? "Not available for this billing cycle yet." : "Payments are not set up yet."}</p>}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {msg && (
        <p role={msg.error ? "alert" : "status"} className={cn("mt-4 rounded-lg px-4 py-3 text-sm font-medium", msg.error ? "bg-failed/12 text-failed" : "bg-mint-50 text-primary-strong")}>
          {msg.error ?? msg.ok}
        </p>
      )}
    </div>
  );
}
