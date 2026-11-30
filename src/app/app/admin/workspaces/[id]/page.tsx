import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { notFound } from "next/navigation";
import { ArrowLeft, Bot, BrainCircuit, HeartPulse, Phone, Receipt, ShieldCheck, SlidersHorizontal, Users, Wallet } from "lucide-react";
import { paiseToInput } from "@/lib/admin/forms";
import { workspaceHealth } from "@/lib/admin/health";
import { callLength, healthRange } from "@/lib/admin/privacy";
import { scrub } from "@/lib/ops";
import { workspaceDetail } from "@/lib/admin/queries";
import { workspaceLoginSummary } from "@/lib/admin/login-metrics";
import { LLM_PROVIDERS, LLM_PROVIDER_IDS } from "@/lib/ai/providers";
import { VAPI_VOICES } from "@/lib/agent-config";
import { requirePlatformAdmin } from "@/lib/auth/platform";
import { CARRIER_NAME, PROVIDER_NAME, type NumberProvider, type SipCarrier } from "@/lib/telephony/numbers-core";
import { formatDateTime } from "@/lib/util";
import { formatPaise, minutesLeft } from "@/lib/wallet-math";
import { ActionForm } from "../../../_components/ActionForm";
import { Badge, Card, CardHeader, Empty, PageTitle, Pager } from "../../../_components/ui";
import { adjustWallet, assignNumberFor, removeNumberFor, retryNumberFor, saveCommercials, setWorkspaceActive } from "../../actions";
import { ActivateAgentsButton, AdminNumberForm, ModelForm } from "../../AdminForms";
import { KIND } from "../../kinds";

export const metadata: Metadata = { title: "Workspace" };
export const dynamic = "force-dynamic";

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block">
    <span className="text-sm font-semibold">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
  </label>
);

const TZ = "Asia/Kolkata";

/** One workspace: wallet (+/−), price per minute, AI model, numbers, agents, members and wallet history. */
export default async function WorkspaceAdminPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tx?: string; hr?: string }> }) {
  await requirePlatformAdmin();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const txPage = Math.max(1, Math.floor(Number(sp.tx) || 1));
  const hr = healthRange(sp.hr);
  const [d, h, logins] = await Promise.all([workspaceDetail(id, txPage), workspaceHealth(id, hr), workspaceLoginSummary(id)]);
  if (!d) notFound();
  const { org } = d;
  const left = minutesLeft(org.walletPaise, org.creditLimitPaise, d.effectiveRatePaise);
  const agentName = new Map(d.agents.map((a) => [a.id, a.name]));
  const first = d.agents[0];
  const providers = LLM_PROVIDER_IDS.map((p) => ({ id: p, label: LLM_PROVIDERS[p].label, models: LLM_PROVIDERS[p].models }));
  const hidden = <input type="hidden" name="orgId" value={org.id} />;

  return (
    <>
      <Link href="/app/admin/workspaces" className="mb-4 inline-flex items-center gap-1.5 text-sm font-bold text-primary"><ArrowLeft size={16} /> Workspaces</Link>
      <PageTitle eyebrow={`Workspace #${org.id} · ${org.industry}`} title={org.name} sub={`Created ${org.createdAt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: TZ })} · ${d.callsMonth} calls this month · ${formatPaise(d.rechargedPaise)} recharged in total`}>
        {org.active ? <Badge tone="green" dot>Active</Badge> : <Badge tone="red" dot>Suspended</Badge>}
        {org.usePlatformKeys && <Badge tone="violet">Platform workspace · not billed</Badge>}
      </PageTitle>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Wallet" sub={`${formatPaise(d.effectiveRatePaise)}/min${org.ratePaisePerMin === null ? " (platform default)" : ""} · ${d.cfg.billingStepSeconds === 1 ? "per-second" : "per started minute"} billing`} icon={Wallet} />
          <div className="grid grid-cols-3 gap-3 text-sm">
            <div className="soft rounded-xl p-3"><p className="text-muted">Balance</p><p className={`digits mt-1 text-xl ${org.walletPaise <= 0 ? "text-failed" : ""}`}>{formatPaise(org.walletPaise)}</p></div>
            <div className="soft rounded-xl p-3"><p className="text-muted">Minutes left</p><p className="digits mt-1 text-xl">{org.usePlatformKeys ? "∞" : left ?? "—"}</p></div>
            <div className="soft rounded-xl p-3"><p className="text-muted">This month</p><p className="digits mt-1 text-xl">{formatPaise(d.spendMonthPaise)}</p><p className="text-xs text-muted">{d.minutesMonth} min</p></div>
          </div>
          <ActionForm action={adjustWallet} submit="Apply" pendingText="Applying…" resetOnOk className="mt-5">
            {hidden}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Action">
                <select name="direction" className="input mt-1.5" defaultValue="add">
                  <option value="add">Add money (+)</option>
                  <option value="deduct">Deduct money (−)</option>
                </select>
              </Field>
              <Field label="Type" hint="A deduction is always an adjustment.">
                <select name="kind" className="input mt-1.5" defaultValue="adjustment">
                  <option value="adjustment">Adjustment</option>
                  <option value="bonus">Bonus / free credit</option>
                  <option value="refund">Refund</option>
                </select>
              </Field>
              <Field label="Amount (₹)"><input name="amount" required inputMode="decimal" placeholder="500" className="input mt-1.5" /></Field>
              <div className="sm:col-span-3">
                <Field label="Reason" hint="Shown in the customer's wallet history."><input name="note" required minLength={3} maxLength={300} placeholder="Offline payment by bank transfer, ref …" className="input mt-1.5" /></Field>
              </div>
            </div>
          </ActionForm>
        </Card>

        <Card>
          <CardHeader title="Price & access" sub="Per-minute price for this customer, how far the wallet may go below zero, and access" icon={SlidersHorizontal} />
          <ActionForm action={saveCommercials} submit="Save price">
            {hidden}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Rate per minute (₹)" hint={`Blank = platform default (${formatPaise(d.cfg.defaultRatePaise)}).`}>
                <input name="rate" inputMode="decimal" defaultValue={paiseToInput(org.ratePaisePerMin)} placeholder={paiseToInput(d.cfg.defaultRatePaise)} className="input mt-1.5" />
              </Field>
              <Field label="Credit limit (₹)" hint="0 = strictly prepaid. Calls stop at −limit.">
                <input name="creditLimit" inputMode="decimal" defaultValue={paiseToInput(org.creditLimitPaise)} className="input mt-1.5" />
              </Field>
            </div>
          </ActionForm>
          {!org.usePlatformKeys && (
            <div className="mt-5 border-t border-line pt-4">
              <p className="text-sm text-ink-2">{org.active ? "Suspending signs every member out and stops its agents from taking or making calls. Data is kept." : "This workspace is suspended. Its members cannot sign in."}</p>
              <ActionForm action={setWorkspaceActive} inline submit={org.active ? "Suspend workspace" : "Activate workspace"} pendingText="Saving…" variant={org.active ? "btn-danger" : ""} className="mt-3 inline-flex flex-wrap items-center gap-2">
                {hidden}
                <input type="hidden" name="active" value={org.active ? "false" : "true"} />
              </ActionForm>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="AI model & voice" sub="Assigned by you — customers only see “AI agent”, never the provider" icon={BrainCircuit} />
          {first ? (
            <ModelForm orgId={org.id} providers={providers} voices={VAPI_VOICES.map((v) => ({ id: v.id, label: v.label }))} current={{ provider: first.llmProvider, model: first.llmModel, voiceId: first.voiceId }} />
          ) : <Empty>This workspace has no agents yet.</Empty>}
        </Card>

        <Card>
          <CardHeader title="Agents" sub="Activate builds the assistants, tools and numbers on the platform's voice account" icon={Bot}>
            <ActivateAgentsButton orgId={org.id} />
          </CardHeader>
          {d.agents.length ? (
            <ul className="divide-y divide-line text-sm">
              {d.agents.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="min-w-0">
                    <span className="font-semibold">{a.name}</span> <span className="text-muted">· {a.agentName} · {a.industry}</span>
                    <span className="block text-xs text-muted">{LLM_PROVIDERS[a.llmProvider as keyof typeof LLM_PROVIDERS]?.label ?? a.llmProvider} · {a.llmModel} · voice {a.voiceProvider}/{a.voiceId}</span>
                  </span>
                  <span className="flex gap-1.5">
                    {a.isDefault && <Badge>Default</Badge>}
                    {!a.active ? <Badge tone="grey">Off</Badge> : a.vapiAssistantId ? <Badge tone="green" dot>Live</Badge> : <Badge tone="amber" dot>Not activated</Badge>}
                  </span>
                </li>
              ))}
            </ul>
          ) : <Empty>No agents.</Empty>}
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader title="Phone numbers" sub="Numbers you assign to this customer; they only see the number and which agent answers" icon={Phone} />
        {d.numbers.length ? (
          <ul className="mb-5 divide-y divide-line text-sm">
            {d.numbers.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="font-semibold">{n.number ?? "Free number (pending)"}</span>
                  {n.label && <span className="text-muted"> · {n.label}</span>}
                  <span className="block text-xs text-muted">
                    {PROVIDER_NAME[n.provider as NumberProvider] ?? n.provider}{n.carrier ? ` · ${CARRIER_NAME[n.carrier as SipCarrier] ?? n.carrier}` : ""} · answered by {n.agentId ? agentName.get(n.agentId) ?? "—" : "—"}
                  </span>
                  {n.lastError && <span className="block text-xs text-failed">{scrub(n.lastError)}</span>}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {n.status === "active" ? <Badge tone="green" dot>Active</Badge> : n.status === "error" ? <Badge tone="red" dot>Error</Badge> : <Badge tone="amber" dot>Pending</Badge>}
                  <ActionForm action={assignNumberFor} inline submit="Move" pendingText="…">
                    {hidden}
                    <input type="hidden" name="id" value={n.id} />
                    <select name="agentId" defaultValue={n.agentId ?? undefined} aria-label="Agent" className="input h-8 py-0 text-xs">
                      {d.agents.filter((a) => a.vapiAssistantId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </ActionForm>
                  {n.status !== "active" && (
                    <ActionForm action={retryNumberFor} inline submit="Retry" pendingText="…" variant="btn-ghost">
                      {hidden}
                      <input type="hidden" name="id" value={n.id} />
                    </ActionForm>
                  )}
                  <ActionForm action={removeNumberFor} inline submit="Remove" pendingText="…" variant="btn-danger">
                    {hidden}
                    <input type="hidden" name="id" value={n.id} />
                  </ActionForm>
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="mb-4 text-sm text-muted">No numbers assigned yet.</p>}
        <AdminNumberForm orgId={org.id} agents={d.agents.filter((a) => a.active).map((a) => ({ id: a.id, name: a.name, connected: Boolean(a.vapiAssistantId) }))} />
      </Card>


      <Card className="mt-5">
        <CardHeader title="Health" sub={`Backend faults since ${formatDateTime(h.since, TZ)} — faults only, no conversations, contacts or recordings`} icon={HeartPulse}>
          <span className="flex gap-1">
            {(["24h", "7d"] as const).map((r) => (
              <Link key={r} prefetch={false} href={`/app/admin/workspaces/${org.id}?hr=${r}`} aria-current={hr === r ? "page" : undefined} className={`btn btn-sm ${hr === r ? "" : "btn-ghost"}`}>{r}</Link>
            ))}
          </span>
        </CardHeader>
        <p className="mb-4 flex items-center gap-2 text-xs text-muted"><ShieldCheck size={14} className="text-primary" /> Privacy: you see faults only — no customer conversations, contacts or recordings.</p>
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className="soft rounded-xl p-3"><p className="text-muted">Faults logged</p><p className="digits mt-1 text-xl">{h.ops.length}{h.ops.length === 30 ? "+" : ""}</p></div>
          <div className="soft rounded-xl p-3"><p className="text-muted">Failed calls</p><p className="digits mt-1 text-xl">{h.failedTotal} <span className="text-sm text-muted">/ {h.totalCalls}</span></p></div>
          <div className="soft rounded-xl p-3"><p className="text-muted">Analysis failed</p><p className="digits mt-1 text-xl">{h.analysisFailed}</p></div>
          <div className="soft rounded-xl p-3"><p className="text-muted">Exports failed</p><p className="digits mt-1 text-xl">{h.exportFailed}</p></div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-semibold">Recent faults</h3>
            {h.ops.length ? (
              <ul className="divide-y divide-line text-sm">
                {h.ops.map((e) => (
                  <li key={e.id} className="py-2">
                    <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      {formatDateTime(e.createdAt, TZ)} <Badge tone={e.level === "warn" ? "amber" : "red"}>{e.area.replace("_", " ")}</Badge>{e.callId ? <span className="digits">call #{e.callId}</span> : null}
                    </span>
                    <span className="mt-0.5 block break-words text-ink-2">{e.message}</span>
                  </li>
                ))}
              </ul>
            ) : <Empty>No faults in this period.</Empty>}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Failed calls</h3>
            {h.reasons.length > 0 && (
              <p className="mb-2 flex flex-wrap gap-1.5">{h.reasons.map((r) => <Badge key={r.reason}>{r.reason} ×{r.count}</Badge>)}</p>
            )}
            {h.failedCalls.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-muted">
                      <th className="py-2 pr-3 font-semibold">When</th>
                      <th className="py-2 pr-3 font-semibold">Call</th>
                      <th className="py-2 pr-3 font-semibold">Direction</th>
                      <th className="py-2 pr-3 font-semibold">Length</th>
                      <th className="py-2 font-semibold">Ended reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {h.failedCalls.map((c) => (
                      <tr key={c.id}>
                        <td className="whitespace-nowrap py-2 pr-3 text-muted">{formatDateTime(c.startedAt, TZ)}</td>
                        <td className="digits py-2 pr-3">#{c.id}</td>
                        <td className="py-2 pr-3">{c.isTest ? "browser test" : c.direction.toLowerCase()}</td>
                        <td className="digits py-2 pr-3">{callLength(c.durationSec)}</td>
                        <td className="break-words py-2 text-xs text-ink-2">{c.endedReason ? scrub(c.endedReason) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty>No failed calls.</Empty>}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Deliveries (webhooks, n8n, Sheets)</h3>
            {h.integrations.length ? (
              <ul className="divide-y divide-line text-sm">
                {h.integrations.map((i) => (
                  <li key={i.id} className="py-2">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span>{i.name} <span className="text-muted">· {i.type}{i.active ? "" : " · off"}</span></span>
                      <span className="flex gap-1.5">
                        {i.failed > 0 && <Badge tone="red">{i.failed} failed</Badge>}
                        {i.retrying > 0 && <Badge tone="amber">{i.retrying} retrying</Badge>}
                        {!i.failed && !i.retrying && <Badge tone="green">OK</Badge>}
                      </span>
                    </span>
                    {i.lastError && i.lastFailureAt && i.lastFailureAt >= h.since && <span className="mt-0.5 block break-words text-xs text-failed">{formatDateTime(i.lastFailureAt, TZ)} · {i.lastError}</span>}
                  </li>
                ))}
              </ul>
            ) : <Empty>No integrations.</Empty>}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Voice provider &amp; setup</h3>
            <ul className="divide-y divide-line text-sm">
              {h.providers.map((p) => (
                <li key={p.provider} className="py-2">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span>{p.provider}</span>
                    {p.resting ? <Badge tone="red" dot>Resting until {formatDateTime(p.cooldownUntil!, TZ)}</Badge> : p.lastErrorAt && p.lastErrorAt >= h.since ? <Badge tone="amber">Recent error{p.lastErrorKind ? ` · ${p.lastErrorKind}` : ""}</Badge> : <Badge tone="green">OK</Badge>}
                  </span>
                  {p.lastError && p.lastErrorAt && p.lastErrorAt >= h.since && <span className="mt-0.5 block break-words text-xs text-failed">{p.lastError}</span>}
                </li>
              ))}
              {d.agents.filter((a) => a.active && !a.vapiAssistantId).map((a) => (
                <li key={`agent-${a.id}`} className="flex items-center justify-between gap-2 py-2"><span>Agent {a.name}</span><Badge tone="amber" dot>Not activated</Badge></li>
              ))}
              {d.numbers.filter((n) => n.status !== "active").map((n) => (
                <li key={`num-${n.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>Number {n.number ?? "free number"} <span className="text-xs text-failed">{n.lastError ? scrub(n.lastError) : n.status}</span></span>
                  <ActionForm action={retryNumberFor} inline submit="Retry" pendingText="…" variant="btn-ghost">
                    {hidden}
                    <input type="hidden" name="id" value={n.id} />
                  </ActionForm>
                </li>
              ))}
              {!h.providers.length && !d.agents.some((a) => a.active && !a.vapiAssistantId) && !d.numbers.some((n) => n.status !== "active") && <li className="py-2 text-muted">Nothing to fix.</li>}
            </ul>
            <div className="mt-3"><ActivateAgentsButton orgId={org.id} /></div>
          </div>
        </div>
      </Card>
      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card flush>
          <div className="p-4 sm:p-5"><CardHeader title="Wallet history" sub="Every recharge, call charge and adjustment" icon={Receipt} /></div>
          {d.transactions.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-y border-line text-left text-xs uppercase tracking-wider text-muted">
                    <th className="px-4 py-2.5 font-semibold">When</th>
                    <th className="px-4 py-2.5 font-semibold">Type</th>
                    <th className="px-4 py-2.5 font-semibold">Details</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {d.transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted">{formatDateTime(t.createdAt, TZ)}</td>
                      <td className="px-4 py-2.5"><Badge tone={KIND[t.kind]?.tone ?? "grey"}>{KIND[t.kind]?.label ?? t.kind}</Badge></td>
                      <td className="max-w-[18rem] px-4 py-2.5 text-ink-2">
                        {t.callId ? <>Call #{t.callId} · {Math.round((t.billedSeconds ?? 0) / 60)} min{t.ratePaisePerMin ? ` @ ${formatPaise(t.ratePaisePerMin)}` : ""}</> : null}
                        {t.note && <span className="block truncate">{t.note}</span>}
                        {t.reference && <span className="block truncate font-mono text-xs text-muted">{t.reference}</span>}
                        {t.createdById && <span className="block text-xs text-muted">by admin #{t.createdById}</span>}
                      </td>
                      <td className={`digits whitespace-nowrap px-4 py-2.5 text-right ${t.amountPaise > 0 ? "text-emerald-700" : ""}`}>{t.amountPaise > 0 ? "+" : ""}{formatPaise(t.amountPaise)}</td>
                      <td className="digits whitespace-nowrap px-4 py-2.5 text-right">{formatPaise(t.balanceAfterPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="px-4 pb-4"><Empty>No wallet activity yet.</Empty></div>}
          <Pager page={txPage} pages={d.txPages} href={(p) => `/app/admin/workspaces/${org.id}?tx=${p}`} />
        </Card>

        <Card>
          <CardHeader title="Members" sub="Role, masked e-mail and last sign-in only" icon={Users} />
          <p className="soft mb-3 rounded-xl px-3 py-2 text-xs text-muted">
            Last 7 days: <span className="digits font-semibold text-ink">{logins.activeUsers7d}</span> of {d.users.length} active ·{" "}
            <span className="digits font-semibold text-ink">{logins.logins7d}</span> sign-ins ·{" "}
            <span className={`digits font-semibold ${logins.failedLogins7d >= 5 && logins.failedLogins7d > logins.logins7d ? "text-failed" : "text-ink"}`}>{logins.failedLogins7d}</span> failed
          </p>
          <ul className="divide-y divide-line text-sm">
            {d.users.map((u) => (
              <li key={u.id} className="py-2.5">
                <span className="font-semibold">{u.role.replace("_", " ").toLowerCase()}</span> {!u.active && <Badge tone="grey">Disabled</Badge>}
                <span className="block truncate text-xs text-muted">{u.email} · last active {u.lastLoginAt ? formatDateTime(u.lastLoginAt, TZ) : "never"}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
