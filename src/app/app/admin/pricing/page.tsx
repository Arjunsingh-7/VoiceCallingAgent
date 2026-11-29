import type { Metadata } from "next";
import { IndianRupee } from "lucide-react";
import { paiseToInput } from "@/lib/admin/forms";
import { requirePlatformAdmin } from "@/lib/auth/platform";
import { platformConfig } from "@/lib/wallet";
import { chargePaise, formatPaise } from "@/lib/wallet-math";
import { ActionForm } from "../../_components/ActionForm";
import { Card, CardHeader, PageTitle } from "../../_components/ui";
import { savePricing } from "../actions";

export const metadata: Metadata = { title: "Pricing & wallet" };
export const dynamic = "force-dynamic";

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block">
    <span className="text-sm font-semibold">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
  </label>
);

/** Platform-wide commercial settings: default price per minute, billing step, recharge rules, welcome credit. */
export default async function PricingPage() {
  await requirePlatformAdmin();
  const c = await platformConfig();
  const example = chargePaise(c.billingStepSeconds === 1 ? 95 : 120, c.defaultRatePaise);

  return (
    <>
      <PageTitle eyebrow="Platform" title="Pricing & wallet" sub="How customers are charged. A workspace's own rate (Workspaces → workspace) overrides the default." />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader title="Prices" icon={IndianRupee} />
          <ActionForm action={savePricing} submit="Save pricing">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Default price per minute (₹)" hint="Charged from the customer's wallet for every billed minute.">
                <input name="defaultRate" required inputMode="decimal" defaultValue={paiseToInput(c.defaultRatePaise)} className="input mt-1.5" />
              </Field>
              <Field label="Billing step" hint="Per started minute is the usual telecom practice.">
                <select name="billingStep" defaultValue={String(c.billingStepSeconds)} className="input mt-1.5">
                  <option value="60">Every started minute (1:05 → 2 min)</option>
                  <option value="1">Per second</option>
                </select>
              </Field>
              <Field label="Minimum recharge (₹)">
                <input name="minRecharge" required inputMode="decimal" defaultValue={paiseToInput(c.minRechargePaise)} className="input mt-1.5" />
              </Field>
              <Field label="Welcome credit for new sign-ups (₹)" hint="0 = no free credit. Lets new customers try real calls.">
                <input name="welcomeCredit" inputMode="decimal" defaultValue={paiseToInput(c.welcomeCreditPaise)} className="input mt-1.5" />
              </Field>
              <Field label="Low-balance warning (₹)" hint="Owners get one e-mail and a banner below this.">
                <input name="lowBalance" inputMode="decimal" defaultValue={paiseToInput(c.lowBalancePaise)} className="input mt-1.5" />
              </Field>
              <Field label="GST on recharges (%)" hint="0 = your prices already include tax.">
                <input name="gstPercent" type="number" min={0} max={28} step={1} defaultValue={c.gstPercent} className="input mt-1.5" />
              </Field>
              <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2">
                <input type="checkbox" name="billTestCalls" defaultChecked={c.billTestCalls} /> Charge browser test calls (they use real voice minutes)
              </label>
            </div>
          </ActionForm>
        </Card>
        <Card>
          <CardHeader title="Example" />
          <p className="text-sm text-ink-2">
            A {c.billingStepSeconds === 1 ? "1 min 35 s" : "1 min 20 s"} call at {formatPaise(c.defaultRatePaise)}/min is billed as{" "}
            {c.billingStepSeconds === 1 ? "95 seconds" : "2 minutes"} = <b className="text-ink">{formatPaise(example)}</b>.
          </p>
          <p className="mt-3 text-sm text-ink-2">
            A new customer starts with {formatPaise(c.welcomeCreditPaise)} and must recharge at least {formatPaise(c.minRechargePaise)}
            {c.gstPercent ? ` + ${c.gstPercent}% GST` : ""}.
          </p>
          <p className="mt-3 text-xs text-muted">Calls never start without money for one billing step, and each call is cut off when the balance runs out.</p>
        </Card>
      </div>
    </>
  );
}
