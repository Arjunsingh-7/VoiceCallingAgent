import type { Metadata } from "next";
import { Download, ExternalLink, FileSpreadsheet, ScrollText, Trash2, Webhook } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { orgEntitlement } from "@/lib/billing/entitlement";
import { BASE_COLUMNS, questionColumnKey } from "@/lib/exports/rows";
import { SHEET_COLUMNS } from "@/lib/integrations/n8n-template";
import { googleOAuthConfigured, googleServiceAccountEmail, integrationHealth, listIntegrations } from "@/lib/integrations/store";
import { ADMINS, MANAGERS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { formatDateTime } from "@/lib/util";
import { Badge, Card, CardHeader, Empty, PageTitle, type Tone } from "../../_components/ui";
import { IntelTabs, PlanGate } from "../_ui";
import { deleteIntegrationAction } from "./actions";
import { SheetsForm, TestButton, WebhookForm } from "./Forms";

export const metadata: Metadata = { title: "Integrations" };

const LOG_TONE: Record<string, Tone> = { queued: "grey", running: "amber", success: "green", retrying: "amber", failed: "red" };

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ google?: string; status?: string; integration?: string }> }) {
  const user = await requireUser(MANAGERS);
  const s = await getSettings(user.orgId);
  const sp = await searchParams;
  const isAdmin = ADMINS.includes(user.role);
  const ent = await orgEntitlement(user.orgId);
  const allowed = ent.active && ent.limits.integrations;
  const [integrations, fields] = await Promise.all([
    listIntegrations(user.db),
    user.db.questionnaireField.findMany({ where: { deletedAt: null, questionnaire: { deletedAt: null, isTemplate: false } }, orderBy: [{ questionnaireId: "asc" }, { position: "asc" }], select: { key: true, label: true } }),
  ]);
  const health = Object.fromEntries(await Promise.all(integrations.map(async (i) => [i.id, await integrationHealth(user.db, i.id)] as const)));
  const seen = new Set<string>();
  const columns = [...BASE_COLUMNS, ...fields.filter((f) => !seen.has(f.key) && seen.add(f.key)).map((f) => ({ key: questionColumnKey(f.key), label: `Q: ${f.label}` }))];
  const logWhere = {
    ...(sp.integration && /^[0-9a-f-]{36}$/i.test(sp.integration) ? { integrationId: sp.integration } : {}),
    ...(sp.status && ["queued", "running", "success", "retrying", "failed"].includes(sp.status) ? { status: sp.status } : {}),
  };
  const logs = await user.db.automationLog.findMany({ where: logWhere, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, event: true, status: true, attempts: true, responseCode: true, error: true, createdAt: true, nextAttemptAt: true, integration: { select: { name: true } } } });
  const serviceAccount = googleServiceAccountEmail();
  const oauth = googleOAuthConfigured();
  const sheets = integrations.filter((i) => i.type === "google_sheets");
  const hooks = integrations.filter((i) => i.type !== "google_sheets");

  const card = (i: (typeof integrations)[number]) => {
    const h = health[i.id];
    return (
      <li key={i.id} className="rounded-xl border border-line p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold text-ink">{i.name}</p>
            <p className="truncate text-xs text-muted">{i.target}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">{i.events.map((e) => <Badge key={e} tone="sky">{e}</Badge>)}</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {i.active ? <Badge tone="green" dot>Active</Badge> : <Badge tone="grey">Paused</Badge>}
            {i.sheets?.auth === "oauth" && !i.sheets.googleConnected && <Badge tone="amber">Google not connected</Badge>}
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-lg bg-canvas p-2"><dt className="text-muted">Delivered (24 h)</dt><dd className="font-semibold text-ink">{h.success24h}</dd></div>
          <div className="rounded-lg bg-canvas p-2"><dt className="text-muted">Failed (24 h)</dt><dd className={h.failed24h ? "font-semibold text-failed" : "font-semibold text-ink"}>{h.failed24h}</dd></div>
          <div className="col-span-2 rounded-lg bg-canvas p-2"><dt className="text-muted">Last success</dt><dd className="font-semibold text-ink">{h.lastSuccessAt ? formatDateTime(h.lastSuccessAt, s.timezone) : "—"}</dd></div>
        </dl>
        {h.lastError && <p className="mt-2 break-words text-xs text-failed">Last error: {h.lastError}</p>}
        {isAdmin && allowed && (
          <div className="mt-3 flex flex-wrap items-start gap-2">
            <TestButton id={i.id} />
            {i.sheets?.auth === "oauth" && <a href={`/api/integrations/google/oauth/start?integration=${i.id}`} className="btn btn-ghost btn-sm"><ExternalLink size={13} /> {i.sheets.googleConnected ? "Reconnect Google" : "Connect with Google"}</a>}
            <form action={deleteIntegrationAction}><input type="hidden" name="id" value={i.id} /><button className="btn btn-ghost btn-sm text-failed"><Trash2 size={13} /> Delete</button></form>
            <details className="w-full">
              <summary className="cursor-pointer text-sm font-semibold text-primary">Edit</summary>
              <div className="mt-3 rounded-xl border border-line bg-canvas p-4">
                {i.sheets ? (
                  <SheetsForm columns={columns} oauthAvailable={oauth} serviceAccount={serviceAccount} initial={{ id: i.id, name: i.name, auth: i.sheets.auth, spreadsheetId: i.sheets.spreadsheetId, worksheet: i.sheets.worksheet, columns: i.sheets.columns, events: i.events, active: i.active }} />
                ) : (
                  <WebhookForm initial={{ id: i.id, name: i.name, events: i.events, mapping: i.webhook?.mapping ?? {}, active: i.active, host: i.webhook?.host ?? "" }} />
                )}
              </div>
            </details>
          </div>
        )}
      </li>
    );
  };

  return (
    <>
      <PageTitle eyebrow="Intelligence" title="Integrations" sub="Send every call's data to n8n, any webhook or a Google Sheet automatically. Deliveries are signed, retried and logged." />
      <IntelTabs current="integrations" canManage />
      {!allowed && <PlanGate message={!ent.active ? ent.message ?? "Choose a plan to continue." : "Google Sheets, n8n and webhooks are in the Growth and Pro plans."} />}
      {sp.google === "connected" && <p role="status" className="mb-5 rounded-xl bg-mint-50 px-4 py-3 text-sm text-primary-strong ring-1 ring-primary/15">Google account connected. Choose the spreadsheet and worksheet below.</p>}
      {sp.google && sp.google !== "connected" && <p role="alert" className="mb-5 rounded-xl bg-failed/12 px-4 py-3 text-sm text-failed">Google connection was not completed ({sp.google}). Try again.</p>}
      {!isAdmin && <p className="mb-5 text-sm text-muted">Only the workspace owner / admin can change integrations.</p>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="n8n & webhooks" sub="HMAC-signed POST for each event, retried with back-off" icon={Webhook} />
          {hooks.length ? <ul className="space-y-3">{hooks.map(card)}</ul> : <Empty>No webhooks yet.</Empty>}
          {isAdmin && allowed && (
            <details className="mt-4" open={!hooks.length}>
              <summary className="cursor-pointer text-sm font-semibold text-primary">Add an n8n / webhook integration</summary>
              <div className="mt-3"><WebhookForm /></div>
            </details>
          )}
          <details className="mt-4 rounded-xl border border-line bg-card p-4">
            <summary className="cursor-pointer text-sm font-semibold text-ink">Connect n8n in 3 minutes (ready-made workflows)</summary>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-ink-2">
              <li>Download a workflow below and import it in n8n (Workflows → Import from file).</li>
              <li><b>Calls → Google Sheet:</b> copy the n8n webhook node&apos;s <b>Production URL</b>, add it above with the event <code>call.completed</code>, then paste the signing secret into the &ldquo;Sign body (HMAC)&rdquo; node and pick your sheet. Row 1 of the sheet needs these titles: <span className="text-muted">{SHEET_COLUMNS.join(", ")}</span>.</li>
              <li><b>New lead → call:</b> create a read+write token on the <b>API &amp; Tokens</b> page, add it in n8n as Header Auth (<code>Authorization</code> = <code>Bearer mv_…</code>).</li>
              <li>Activate the workflow, press <b>Test</b> here, then make a test call. Download the sheet as Excel any time (File → Download → .xlsx).</li>
            </ol>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href="/api/integrations/n8n-template?kind=calls-to-sheet" download className="btn btn-ghost h-9 text-sm"><Download size={15} /> Calls → Google Sheet</a>
              <a href="/api/integrations/n8n-template?kind=lead-to-call" download className="btn btn-ghost h-9 text-sm"><Download size={15} /> New lead → call</a>
            </div>
            <p className="mt-2 text-xs text-muted">n8n must be reachable on a public https address (n8n Cloud or your own domain); localhost is refused.</p>
          </details>
        </Card>
        <Card>
          <CardHeader title="Google Sheets" sub="One row per call, updated in place by Call ID" icon={FileSpreadsheet} />
          {!serviceAccount && !oauth ? (
            <p className="text-sm text-muted">Google is not set up on this server yet. Ask the platform owner to add a Google service account (or OAuth client) — see docs/INTEGRATIONS.md.</p>
          ) : (
            <>
              {sheets.length ? <ul className="space-y-3">{sheets.map(card)}</ul> : <Empty>No sheets connected yet.</Empty>}
              {isAdmin && allowed && (
                <details className="mt-4" open={!sheets.length}>
                  <summary className="cursor-pointer text-sm font-semibold text-primary">Add a Google Sheet</summary>
                  <div className="mt-3 space-y-3">
                    {oauth && <a href="/api/integrations/google/oauth/start" className="btn btn-ghost btn-sm"><ExternalLink size={13} /> Connect with Google first (to use your own account)</a>}
                    <SheetsForm columns={columns} oauthAvailable={oauth} serviceAccount={serviceAccount} />
                  </div>
                </details>
              )}
            </>
          )}
        </Card>
      </div>

      <Card className="mt-5" flush>
        <div className="p-5 pb-0 sm:p-6 sm:pb-0">
          <CardHeader title="Delivery log" sub="Latest 50 deliveries" icon={ScrollText}>
            <form action="/app/intelligence/integrations" className="flex flex-wrap gap-2">
              <label className="sr-only" htmlFor="log-integration">Integration</label>
              <select id="log-integration" name="integration" defaultValue={sp.integration ?? ""} className="input h-9 w-auto py-0 text-sm"><option value="">All integrations</option>{integrations.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
              <label className="sr-only" htmlFor="log-status">Status</label>
              <select id="log-status" name="status" defaultValue={sp.status ?? ""} className="input h-9 w-auto py-0 text-sm"><option value="">Any status</option>{["queued", "running", "success", "retrying", "failed"].map((x) => <option key={x} value={x}>{x}</option>)}</select>
              <button className="btn btn-ghost btn-sm">Filter</button>
            </form>
          </CardHeader>
        </div>
        {logs.length ? (
          <div className="scroll-thin overflow-x-auto">
            <table className="table">
              <thead><tr><th scope="col">Time</th><th scope="col">Integration</th><th scope="col">Event</th><th scope="col">Status</th><th scope="col">Attempts</th><th scope="col">Response</th><th scope="col">Error</th></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap text-sm">{formatDateTime(l.createdAt, s.timezone)}</td>
                    <td className="text-sm">{l.integration.name}</td>
                    <td><code className="text-xs">{l.event}</code></td>
                    <td><Badge tone={LOG_TONE[l.status] ?? "grey"} dot>{l.status}</Badge>{l.status === "retrying" && <span className="block text-[0.7rem] text-muted">next {formatDateTime(l.nextAttemptAt, s.timezone)}</span>}</td>
                    <td className="text-sm">{l.attempts}</td>
                    <td className="text-sm">{l.responseCode ?? "—"}</td>
                    <td className="max-w-xs truncate text-xs text-failed" title={l.error ?? undefined}>{l.error ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-5 sm:p-6"><Empty>No deliveries yet.</Empty></div>
        )}
      </Card>
    </>
  );
}
