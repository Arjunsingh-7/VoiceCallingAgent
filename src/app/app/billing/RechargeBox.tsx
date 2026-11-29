"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, Smartphone } from "lucide-react";
import { cn } from "@/lib/util";
import { confirmRecharge, startRecharge } from "./actions";

type HandlerResponse = { razorpay_payment_id?: string; razorpay_order_id?: string; razorpay_signature?: string };
type RazorpayInstance = { open(): void; on(event: string, cb: (r: { error?: { description?: string } }) => void): void };
type RazorpayCtor = new (opts: Record<string, unknown>) => RazorpayInstance;

/** Loads Razorpay Checkout only when someone pays (the billing page CSP allows checkout.razorpay.com). */
function loadRazorpay(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("The payment window did not load.")));
    s.onerror = () => reject(new Error("Could not load the payment window. Check your connection."));
    document.body.appendChild(s);
  });
}

const PRESETS = [500, 1000, 2000, 5000];
const inr = (rupees: number) => `₹${rupees.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * Recharge: preset or custom amount (whole rupees, at least the minimum). Pays with UPI, cards, netbanking
 * or wallets in Razorpay Checkout; the server confirms the payment with Razorpay before crediting.
 */
export function RechargeBox({ minRupees, gstPercent, ratePerMinRupees }: { minRupees: number; gstPercent: number; ratePerMinRupees: number }) {
  const router = useRouter();
  const presets = PRESETS.filter((p) => p >= minRupees);
  const [amount, setAmount] = useState(String(presets[1] ?? presets[0] ?? minRupees));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);

  const rupees = Number(amount.replace(/[,₹\s]/g, ""));
  const valid = Number.isInteger(rupees) && rupees >= minRupees;
  const gst = valid ? Math.round(rupees * gstPercent) / 100 : 0;
  const minutes = valid && ratePerMinRupees > 0 ? Math.floor(rupees / ratePerMinRupees) : null;

  async function pay() {
    if (!valid || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await startRecharge({ rupees });
      if ("error" in res) {
        setMsg({ error: res.error });
        setBusy(false);
        return;
      }
      const Razorpay = await loadRazorpay();
      const rz = new Razorpay({
        key: res.keyId,
        order_id: res.orderId,
        amount: res.amountPaise,
        currency: res.currency,
        name: "MultiVoice",
        description: res.description,
        prefill: { name: res.name, email: res.email },
        theme: { color: "#10b981" },
        handler: (r: HandlerResponse) => {
          setMsg({ ok: "Payment received — confirming…" });
          void (async () => {
            const v = await confirmRecharge(r);
            setMsg(v.error ? { error: v.error } : { ok: v.ok });
            setBusy(false);
            router.refresh();
          })();
        },
        modal: { ondismiss: () => { setBusy(false); setMsg((m) => m ?? { error: "Payment window closed. No money was taken." }); } },
      });
      rz.on("payment.failed", (r) => setMsg({ error: r.error?.description ?? "The payment failed. No money was taken." }));
      rz.open();
    } catch (e) {
      setMsg({ error: e instanceof Error ? e.message : "Could not start the payment." });
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Recharge amount">
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setAmount(String(p))}
            aria-pressed={rupees === p}
            className={cn("rounded-lg px-4 py-2 text-sm font-semibold ring-1 transition-colors", rupees === p ? "bg-primary text-on-primary ring-primary" : "bg-card text-ink ring-line hover:ring-ink/30")}
          >
            {inr(p)}
          </button>
        ))}
      </div>
      <label className="mt-4 block max-w-xs">
        <span className="text-sm font-semibold">Or enter an amount (₹)</span>
        <input
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 7))}
          className="input mt-1.5 h-11"
          aria-describedby="recharge-help"
        />
      </label>
      <p id="recharge-help" className="mt-1.5 text-xs text-muted">Minimum {inr(minRupees)}.{minutes !== null && ` About ${minutes.toLocaleString("en-IN")} call minutes at ${inr(ratePerMinRupees)}/min.`}</p>

      {valid && (
        <dl className="mt-4 max-w-xs space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Wallet credit</dt><dd className="font-semibold">{inr(rupees)}</dd></div>
          {gstPercent > 0 && <div className="flex justify-between"><dt className="text-muted">GST {gstPercent}%</dt><dd>{inr(gst)}</dd></div>}
          <div className="flex justify-between border-t border-line pt-1"><dt className="font-semibold">You pay</dt><dd className="font-bold">{inr(rupees + gst)}</dd></div>
        </dl>
      )}

      <button type="button" onClick={() => void pay()} disabled={!valid || busy} className="btn mt-4">
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Smartphone size={16} />} Recharge with UPI / card / netbanking
      </button>
      {msg?.ok && <p role="status" className="mt-3 rounded-lg bg-mint-50 px-3 py-2 text-sm font-medium text-primary-strong">{msg.ok}</p>}
      {msg?.error && <p role="alert" className="mt-3 rounded-lg bg-failed/12 px-3 py-2 text-sm font-medium text-failed">{msg.error}</p>}
    </div>
  );
}
