import type { Metadata } from "next";
import Link from "@/components/PortalLink";
import { Activity, ArrowDownToLine, ArrowUpFromLine, CircleCheck, CircleX, ListTree, Plug, RotateCw, Workflow } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { requireEntitlement } from "@/lib/billing/entitlement";
import { AUTOMATION_EVENTS, type AutomationEvent } from "@/lib/intel/types";
import { MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { formatDateTime } from "@/lib/util";
import { Badge, Card, CardHeader, Empty, PageTitle, Pager, Stat, type Tone } from "../_components/ui";

export const metadata: Metadata = { title: "Automations" };

const PAGE = 30;

const EVENT_INFO: Record<AutomationEvent, string> = {
  "call.started": "A call was answered and the conversation began.",
  "call.completed": "A call has ended and its transcript, answers and lead score are saved.",
  "call.failed": "A call could not be placed, was not answered, was busy or failed.",
  "answer.extracted": "The agent recorded a customer's answer during a call.",
  "answer.verified": "Answers were confirmed — by the post-call check or by your team.",
  "conversation.answer.extracted": "Same as answer.extracted (older name, still sent).",
  "conversation.verified": "Same as answer.verified (older name, still sent).",
  "lead.qualified": "A caller scored as a hot or qualified lead.",
  "lead.followup_required": "The caller needs a follow-up or a callback.",
  "appointment.booked": "The agent booked an appointment or visit.",
  "consultation.requested": "The caller said yes to a consultation: name, mobile number and preferred time.",
  "export.requested": "Someone queued an Excel / CSV export.",
};

const STATUS_TONE: Record<string, Tone> = { success: "green", failed: "red", retrying: "amber", queued: "grey", running: "blue" };
const STATUSES = ["success", "failed", "retrying", "queued", "running"] as const;
const TYPE_LABEL: Record<string, string> = { n8n: "n8n", webhook: "Webhook", google_sheets: "Google Sheets" };

export default async function AutomationsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const user = await requireUser(MANAGERS);
  let gate: string | null = null;
  try {
    await requireEntitlement(user.orgId, "integrations");
  } catch (e) {
    gate = e instanceof Error ? e.message : "Automations are not in your plan.";
  }

  if (gate) {
    return (
      <>
        <PageTitle eyebrow="Automation" title="Automations" sub="Send every call, answer and qualified lead to n8n, Google Sheets, WhatsApp, email or your CRM." />
        <Card>
          <p className="text-sm text-ink-2">{gate}</p>
          <Link href="/app/billing" className="btn btn-sm mt-4">See plans</Link>
        </Card>
      </>
    );
  }

  const db = user.db;
  const s = await getSettings(user.orgId);
  const sp = await searchParams;
  const status = (STATUSES as readonly string[]).includes(sp.status ?? "") ? sp.status : undefined;
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const now = Date.now();
  const day = new Date(now - 86_400_000);
  const week = new Date(now - 7 * 86_400_000);

  const [integrations, h24, h7, total, logs] = await Promise.all([
    db.integration.findMany({ where: { deletedAt: null }, select: { id: true, name: true, type: true, events: true, active: true, lastSuccessAt: true, lastFailureAt: true, lastError: true }, orderBy: { createdAt: "asc" } }),
    db.automationLog.groupBy({ by: ["status"], where: { createdAt: { gte: day } }, _count: true }),
    db.automationLog.groupBy({ by: ["status"], where: { createdAt: { gte: week } }, _count: true }),
    db.automationLog.count({ where: status ? { status } : {} }),
    db.automationLog.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: { id: true, event: true, status: true, attempts: true, responseCode: true, error: true, createdAt: true, nextAttemptAt: true, idempotencyKey: true, durationMs: true, integration: { select: { name: true, type: true } } },
    }),
  ]);
  const count = (rows: { status: string; _count: number }[], k: string) => rows.find((r) => r.status === k)?._count ?? 0;
  const active = integrations.filter((i) => i.active);
  const rate = (rows: { status: string; _count: number }[]) => {
    const ok = count(rows, "success");
    const bad = count(rows, "failed");
    return ok + bad ? `${Math.round((ok / (ok + bad)) * 100)}%` : "—";
  };
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const link = (p: Partial<{ status: string; page: number }>) => {
    const u = new URLSearchParams();
    const m = { status, page, ...p };
    if (m.status) u.set("status", m.status);
    if (m.page && m.page > 1) u.set("page", String(m.page));
    return `/app/automations${u.size ? `?${u}` : ""}`;
  };
  const chip = (on: boolean) => `whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold ring-1 transition-colors ${on ? "bg-primary text-on-primary ring-primary" : "bg-card text-ink-2 ring-line hover:ring-ink/25"}`;

  return (
    <>
      <PageTitle eyebrow="Automation" title="Automations" sub="Events MultiVoice sends to n8n, webhooks and Google Sheets — every delivery is signed, retried and logged. Calling never depends on them.">
        <Link href="/app/intelligence/integrations" className="btn btn-sm"><Plug size={15} /> Configure integrations</Link>
      </PageTitle>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Active integrations" value={active.length} hint={`${integrations.length} configured`} icon={Plug} />
        <Stat label="Delivered · 24 h" value={count(h24, "success")} hint={`Success rate ${rate(h24)}`} icon={CircleCheck} />
        <Stat label="Failed · 24 h" value={count(h24, "failed")} hint={`${count(h24, "retrying")} retrying now`} icon={CircleX} />
        <Stat label="Delivered · 7 days" value={count(h7, "success")} hint={`Success rate ${rate(h7)} · ${count(h7, "failed")} failed`} icon={Activity} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Events" sub="What MultiVoice sends out, and who receives it" icon={ArrowUpFromLine} />
          <ul className="divide-y divide-line">
            {AUTOMATION_EVENTS.map((ev) => {
              const subs = active.filter((i) => i.events.includes(ev));
              return (
                <li key={ev} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                  <span className="min-w-0 flex-1">
                    <code className="text-[0.8rem] font-semibold text-primary">{ev}</code>
                    <span className="mt-0.5 block text-xs text-muted">{EVENT_INFO[ev]}</span>
                  </span>
                  <span className="flex flex-wrap justify-end gap-1">
                    {subs.length ? subs.map((i) => <Badge key={i.id} tone="sky">{i.name}</Badge>) : <span className="text-xs text-muted">Not subscribed</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Destinations" icon={Workflow} />
            {integrations.length ? (
              <ul className="space-y-2">
                {integrations.map((i) => (
                  <li key={i.id} className="rounded-lg border border-line bg-card-2 px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-medium">{i.name}</span>
                      <span className="flex shrink-0 gap-1.5">
                        <Badge tone="grey">{TYPE_LABEL[i.type] ?? i.type}</Badge>
                        {i.active ? <Badge tone="green" dot>on</Badge> : <Badge tone="grey">paused</Badge>}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {i.lastSuccessAt ? `Last delivery ${formatDateTime(i.lastSuccessAt, s.timezone)}` : "No delivery yet"}
                      {i.lastFailureAt && (!i.lastSuccessAt || i.lastFailureAt > i.lastSuccessAt) ? <span className="text-failed"> · last error: {i.lastError?.slice(0, 90)}</span> : null}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No integrations yet. Add an n8n webhook or a Google Sheet to start automating.</Empty>
            )}
          </Card>

          <Card>
            <CardHeader title="n8n → MultiVoice" sub="Read and update data from your workflows" icon={ArrowDownToLine} />
            <p className="text-sm text-ink-2">
              Create a token on <Link href="/app/developers" className="font-semibold text-primary hover:underline">API &amp; Tokens</Link>, then use an HTTP Request node:
            </p>
            <pre className="scroll-thin mt-3 overflow-x-auto rounded-lg border border-line bg-field p-3 text-[0.75rem] leading-relaxed text-ink-2">
{`GET /api/v1/conversations?leadStatus=hot
Authorization: Bearer mv_xxxxxxxx_…`}
            </pre>
            <p className="mt-2 text-xs text-muted">The full list of endpoints is in the OpenAPI file at /api/v1/openapi.json.</p>
          </Card>
        </div>
      </div>

      <Card flush className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><ListTree size={16} className="text-primary" /> Execution log</p>
          <div className="scroll-thin flex max-w-full gap-1.5 overflow-x-auto">
            <Link href={link({ status: "", page: 1 })} className={chip(!status)}>All</Link>
            {STATUSES.map((k) => <Link key={k} href={link({ status: k, page: 1 })} className={chip(status === k)}>{k}</Link>)}
          </div>
        </div>
        {logs.length ? (
          <div className="scroll-thin overflow-x-auto">
            <table className="table min-w-[880px]">
              <thead><tr><th>Event</th><th>Destination</th><th>Status</th><th>Attempts</th><th>Response</th><th>Error / next try</th><th>Time</th><th>Delivery id</th></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td><code className="text-[0.78rem] text-ink-2">{l.event}</code></td>
                    <td className="max-w-40 truncate text-sm">{l.integration?.name ?? "—"}</td>
                    <td><Badge tone={STATUS_TONE[l.status] ?? "grey"} dot>{l.status}</Badge></td>
                    <td className="digits text-sm">{l.attempts}</td>
                    <td className="text-sm text-ink-2">{l.responseCode ?? "—"}{l.durationMs ? <span className="text-muted"> · {l.durationMs} ms</span> : null}</td>
                    <td className="max-w-72 text-xs">
                      {l.status === "retrying" ? <span className="text-warning">Next try {formatDateTime(l.nextAttemptAt, s.timezone)}</span> : null}
                      {l.error ? <span className="line-clamp-2 text-failed">{l.error}</span> : l.status !== "retrying" ? <span className="text-muted">—</span> : null}
                    </td>
                    <td className="whitespace-nowrap text-sm text-muted">{formatDateTime(l.createdAt, s.timezone)}</td>
                    <td className="font-mono text-[0.7rem] text-muted" title={l.idempotencyKey}>{l.idempotencyKey.length > 26 ? `${l.idempotencyKey.slice(0, 26)}…` : l.idempotencyKey}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4"><Empty>{status ? `No ${status} deliveries.` : "No deliveries yet. Events appear here once an integration is active and calls happen."}</Empty></div>
        )}
        <div className="flex items-center justify-between border-t border-line px-4 py-2 text-xs text-muted">
          <span><RotateCw size={12} className="mr-1 inline" /> Failed deliveries retry after 1 min, 5 min, 30 min, 2 h and 6 h.</span>
        </div>
        <Pager page={page} pages={pages} href={(p) => link({ page: p })} />
      </Card>
    </>
  );
}
