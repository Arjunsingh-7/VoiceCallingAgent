import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { AlertTriangle, Building2, Clock, IndianRupee, Receipt, TrendingUp, Wallet } from "lucide-react";
import { platformOverview } from "@/lib/admin/queries";
import { requirePlatformAdmin } from "@/lib/auth/platform";
import { formatDateTime } from "@/lib/util";
import { formatPaise } from "@/lib/wallet-math";
import { Badge, Card, CardHeader, Empty, PageTitle, Stat } from "../_components/ui";
import { KIND } from "./kinds";

export const metadata: Metadata = { title: "Admin console" };
export const dynamic = "force-dynamic";

const usd = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Platform owner overview: money in (recharges), money earned (call charges), provider cost and margin. */
export default async function AdminOverview() {
  await requirePlatformAdmin();
  const d = await platformOverview();
  const month = d.since.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

  return (
    <>
      <PageTitle eyebrow="Platform" title="Admin console" sub={`Your SaaS business at a glance — ${month}. Customers never see providers, keys or these numbers.`}>
        <Link href="/app/admin/workspaces" className="btn btn-sm"><Building2 size={15} /> Workspaces</Link>
        <Link href="/app/admin/pricing" className="btn btn-ghost btn-sm"><IndianRupee size={15} /> Pricing</Link>
      </PageTitle>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Workspaces" value={d.workspaces} hint={`${d.activeWorkspaces} active`} icon={Building2} />
        <Stat label="Recharges this month" value={formatPaise(d.rechargeMonthPaise)} hint={`${d.rechargeMonthCount} payments · ${formatPaise(d.rechargeAllPaise)} all time`} icon={Wallet} />
        <Stat label="Call revenue this month" value={formatPaise(d.chargesMonthPaise)} hint={`${d.billedMinutesMonth.toLocaleString("en-IN")} billed min · ${d.billedCallsMonth} calls`} icon={Receipt} />
        <Stat label="Wallet float" value={formatPaise(d.floatPaise)} hint="Prepaid money not yet used by customers" icon={Clock} />
      </div>

      <Card className="mt-5">
        <CardHeader title="Margin this month" sub="Call revenue minus what the voice platform charged for those calls" icon={TrendingUp} />
        <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
          <div className="soft rounded-xl p-4"><p className="text-muted">Call revenue</p><p className="digits mt-1 text-xl">{formatPaise(d.chargesMonthPaise)}</p></div>
          <div className="soft rounded-xl p-4">
            <p className="text-muted">Provider cost</p>
            <p className="digits mt-1 text-xl">{usd(d.providerCostUsdCents)}</p>
            <p className="mt-1 text-xs text-muted">≈ {formatPaise(d.providerCostPaise)} at ₹{d.usdInr}/USD (set USD_INR_RATE)</p>
          </div>
          <div className="soft rounded-xl p-4">
            <p className="text-muted">Gross margin</p>
            <p className={`digits mt-1 text-xl ${d.marginPaise < 0 ? "text-failed" : ""}`}>{formatPaise(d.marginPaise)}</p>
            {d.chargesMonthPaise > 0 && <p className="mt-1 text-xs text-muted">{Math.round((d.marginPaise / d.chargesMonthPaise) * 100)}% of call revenue</p>}
          </div>
        </div>
        <p className="mt-3 text-xs text-muted">Provider cost is what Vapi reports per call (voice, AI model, telephony); carrier fees billed outside Vapi are not included.</p>
      </Card>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Low balance" sub={`Active workspaces under ${formatPaise(d.lowBalancePaise)}`} icon={AlertTriangle} />
          {d.lowBalance.length ? (
            <ul className="divide-y divide-line">
              {d.lowBalance.slice(0, 12).map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <Link href={`/app/admin/workspaces/${o.id}`} className="min-w-0 truncate font-medium text-primary hover:underline">{o.name}</Link>
                  <span className="flex shrink-0 items-center gap-2">
                    {o.walletPaise + o.creditLimitPaise <= 0 && <Badge tone="red">Empty</Badge>}
                    <span className="digits">{formatPaise(o.walletPaise)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : <Empty>Every active workspace has enough balance.</Empty>}
        </Card>

        <Card>
          <CardHeader title="Latest wallet activity" sub="Recharges, call charges and adjustments across all workspaces" icon={Receipt} />
          {d.latest.length ? (
            <ul className="divide-y divide-line">
              {d.latest.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0">
                    <Link href={`/app/admin/workspaces/${t.organization.id}`} className="block truncate font-medium text-primary hover:underline">{t.organization.name}</Link>
                    <span className="text-xs text-muted">{formatDateTime(t.createdAt, "Asia/Kolkata")}{t.note ? ` · ${t.note}` : ""}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <Badge tone={KIND[t.kind]?.tone ?? "grey"}>{KIND[t.kind]?.label ?? t.kind}</Badge>
                    <span className={`digits ${t.amountPaise < 0 ? "text-ink-2" : "text-emerald-700"}`}>{t.amountPaise > 0 ? "+" : ""}{formatPaise(t.amountPaise)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : <Empty>No wallet activity yet.</Empty>}
        </Card>
      </div>
    </>
  );
}
