import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Bell, Headset, LogOut, Search } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { orgEntitlement } from "@/lib/billing/entitlement";
import { closeStaleCalls } from "@/lib/dialer";
import { loadOrg } from "@/lib/org";
import { providerHealth } from "@/lib/providers/state";
import { ADMINS, MANAGERS, ROLE_LABELS } from "@/lib/roles";
import { logout } from "../actions";
import { Nav } from "./_components/Nav";
import { ThemeToggle, type PortalTheme } from "./_components/ThemeToggle";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { default: "Portal", template: "%s · MultiVoice" }, robots: { index: false, follow: false } };

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const db = user.db;
  // Calls whose end report never arrived stop counting as live after 45 minutes (same rule as the dialer).
  const orgForCleanup = await loadOrg(user.orgId);
  if (orgForCleanup) await closeStaleCalls(orgForCleanup).catch(() => 0);
  const [openTasks, liveCalls, ent] = await Promise.all([
    db.task.count({ where: { status: { not: "DONE" } } }),
    db.call.count({ where: { endedAt: null, status: { in: ["queued", "ringing", "in-progress", "forwarding"] } } }),
    orgEntitlement(user.orgId),
  ]);
  // System status for the top bar: is the default agent able to take calls right now?
  const org = orgForCleanup;
  const health = org ? await providerHealth(org).catch(() => null) : null;
  const ready = health ? Object.values(health).filter((h) => h.configured && !(h.restingUntil && h.restingUntil > new Date())).length : 0;
  const status = ready > 0 ? { tone: "ok", label: "All systems operational" } : health && Object.values(health).some((h) => h.configured) ? { tone: "warn", label: "Voice provider resting" } : { tone: "off", label: "Voice not connected" };
  const planLabel = ent.state === "trial" ? "Trial" : ent.state === "complimentary" ? "Pro" : ent.plan === "trial" ? "Trial ended" : ent.plan.charAt(0).toUpperCase() + ent.plan.slice(1);
  const canPay = ADMINS.includes(user.role);
  // Portal theme (glass dark by default, glass light on request), saved by the theme toggle.
  const theme: PortalTheme = (await cookies()).get("mv-theme")?.value === "light" ? "light" : "dark";
  return (
    <div className="theme-ops min-h-svh lg:grid lg:grid-cols-[232px_minmax(0,1fr)]" data-theme={theme}>
      <div aria-hidden className="ops-orbs"><span /><span /><span /></div>
      <Nav
        theme={theme}
        canManage={MANAGERS.includes(user.role)}
        isAdmin={ADMINS.includes(user.role)}
        openTasks={openTasks}
        liveCalls={liveCalls}
        user={{ name: user.name, role: ROLE_LABELS[user.role], org: user.orgName }}
        footer={
          <form action={logout}>
            <button type="submit" title="Sign out" aria-label="Sign out" className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-subtle hover:text-ink">
              <LogOut size={17} />
            </button>
          </form>
        }
      />
      <div className="min-w-0">
        <header className="ops-bar sticky top-0 z-20 hidden border-b border-line bg-sidebar lg:block">
          <div className="flex h-16 items-center gap-3 px-6 xl:px-8">
            <div className="flex min-w-0 items-center gap-2.5 rounded-lg border border-line bg-card px-3 py-1.5" title="Your workspace">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-primary text-[0.7rem] font-bold text-on-primary">{user.orgName.slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0">
                <span className="block max-w-[14rem] truncate text-[0.82rem] font-semibold leading-tight">{user.orgName}</span>
                <span className="block text-[0.68rem] leading-tight text-muted">{planLabel} workspace</span>
              </span>
            </div>
            <Link href="/app/settings" className="hidden items-center gap-2 rounded-lg px-2.5 py-1.5 text-[0.78rem] text-muted hover:bg-card xl:inline-flex" title="Voice provider status">
              <span className={`h-2 w-2 rounded-full ${status.tone === "ok" ? "bg-connected" : status.tone === "warn" ? "bg-warning" : "bg-muted"}`} />
              {status.label}
            </Link>
            <div className="flex-1" />
            <form action="/app/contacts" className="relative hidden w-full max-w-xs xl:block">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input name="q" placeholder="Search contacts…" aria-label="Search contacts" className="input h-9 pl-9 text-[0.82rem]" />
            </form>
            <Link href="/app/follow-ups" className="relative grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-card hover:text-ink" aria-label={openTasks ? `${openTasks} open follow-ups` : "Follow-ups"}>
              <Bell size={18} />
              {openTasks > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-failed ring-2 ring-canvas" />}
            </Link>
            <ThemeToggle initial={theme} />
            <Link href="/app/test-call" className="btn btn-sm"><Headset size={16} /> Test call</Link>
          </div>
        </header>
        {/* Trial reminders live on the Overview and Billing pages; only a lapsed or failed payment is shown everywhere. */}
        {ent.message && (!ent.active || ent.state === "grace") && (
          <div role="alert" className="border-b border-failed/25 bg-failed/10 px-4 py-2.5 text-sm text-ink sm:px-6 lg:px-8 xl:px-10">
            <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2">
              <p className="font-medium">
                {ent.message}
                {!ent.active && " Your data is safe; calls, the dialer and integrations are paused."}
              </p>
              {canPay ? (
                <Link href="/app/billing" className="btn btn-sm">{ent.active ? "Update payment" : "Choose a plan"}</Link>
              ) : (
                <span className="text-xs">Ask your workspace owner to choose a plan.</span>
              )}
            </div>
          </div>
        )}
        <main className="mx-auto max-w-[1400px] px-4 pb-28 pt-5 sm:px-6 lg:px-6 lg:pb-10 lg:pt-6 xl:px-8">{children}</main>
      </div>
    </div>
  );
}
