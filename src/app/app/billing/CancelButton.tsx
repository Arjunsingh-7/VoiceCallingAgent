"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelSubscription, type BillingResult } from "./actions";

/** Stops renewal (Razorpay). Asks first; the plan stays active until the end of the paid period. */
export function CancelButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [res, setRes] = useState<BillingResult | null>(null);
  return (
    <div>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        disabled={pending}
        onClick={() => {
          if (!window.confirm("Cancel the subscription? Your plan stays active until the end of the period you paid for, then the workspace stops taking calls.")) return;
          start(async () => {
            setRes(await cancelSubscription());
            router.refresh();
          });
        }}
      >
        {pending ? "Cancelling…" : "Cancel subscription"}
      </button>
      {res && <p role={res.error ? "alert" : "status"} className={`mt-2 text-sm ${res.error ? "text-failed" : "text-primary-strong"}`}>{res.error ?? res.ok}</p>}
    </div>
  );
}
