import type { Metadata } from "next";
import { BookOpen, Code2, KeyRound, Workflow } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { orgEntitlement } from "@/lib/billing/entitlement";
import { listApiTokens } from "@/lib/intel-admin/tokens";
import { ADMINS } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { siteUrl } from "@/lib/site";
import { formatDateTime } from "@/lib/util";
import { Badge, Card, CardHeader, Empty, PageTitle } from "../_components/ui";
import { PlanGate } from "../intelligence/_ui";
import { revokeTokenAction } from "./actions";
import { TokenForm } from "./TokenForm";

export const metadata: Metadata = { title: "API & tokens" };

const ENDPOINTS: [string, string, string][] = [
  ["GET", "/conversations", "Calls with current answers, lead status, score (filters + paging)"],
  ["GET", "/conversations/:id", "One call: analysis, answers, transcript, live events"],
  ["GET", "/conversations/:id/answers", "Answers; ?history=1 adds earlier versions"],
  ["POST", "/conversations/:id/verify", "Verify all answers (signed-in Manager)"],
  ["PATCH", "/answers/:id", "Correct / verify one answer (signed-in Manager)"],
  ["GET · POST", "/questionnaires", "List / create questionnaires"],
  ["GET · PATCH · DELETE", "/questionnaires/:id", "Read / update / soft-delete"],
  ["GET · POST", "/exports", "List / queue Excel or CSV exports"],
  ["GET", "/exports/:id/download", "Download a finished export"],
  ["GET", "/integrations, /integrations/logs", "Integrations (secrets masked) and delivery log"],
  ["POST", "/integrations/n8n/configure", "Create / update an n8n webhook (Admin)"],
  ["GET", "/conversation-intelligence/overview", "KPIs and activity"],
];

export default async function DevelopersPage() {
  const user = await requireUser(ADMINS);
  const s = await getSettings(user.orgId);
  const [tokens, ent] = await Promise.all([listApiTokens(user.db), orgEntitlement(user.orgId)]);
  const base = `${siteUrl()}/api/v1`;
  const allowed = ent.active && ent.limits.integrations;
  return (
    <>
      <PageTitle eyebrow="Admin" title="API & tokens" sub="Read your workspace's conversations, answers and leads from n8n, scripts or your own CRM with the MultiVoice REST API." />
      {!allowed && <PlanGate message={!ent.active ? ent.message ?? "Choose a plan to continue." : "The REST API is in the Growth and Pro plans."} />}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-5">
          <Card flush>
            <div className="p-5 pb-0 sm:p-6 sm:pb-0"><CardHeader title="API tokens" sub="Tokens act with Manager rights. Only a hash is stored." icon={KeyRound} /></div>
            {tokens.length ? (
              <ul className="divide-y divide-line">
                {tokens.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-3 sm:px-6">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-ink">{t.name}</span>
                      <span className="block text-xs text-muted"><code>mv_{t.prefix}_••••</code> · created {formatDateTime(t.createdAt, s.timezone)} · {t.lastUsedAt ? `last used ${formatDateTime(t.lastUsedAt, s.timezone)}` : "never used"}</span>
                    </span>
                    <span className="flex gap-1.5">{t.scopes.map((sc) => <Badge key={sc} tone="sky">{sc}</Badge>)}</span>
                    {t.revokedAt ? <Badge tone="grey">Revoked</Badge> : (
                      <form action={revokeTokenAction}><input type="hidden" name="id" value={t.id} /><button className="btn btn-ghost btn-sm text-failed">Revoke</button></form>
                    )}
                  </li>
                ))}
              </ul>
            ) : <div className="p-5 sm:p-6"><Empty>No tokens yet.</Empty></div>}
          </Card>

          <Card flush>
            <div className="p-5 pb-0 sm:p-6 sm:pb-0"><CardHeader title="Endpoints" sub={base} icon={BookOpen} /></div>
            <div className="scroll-thin overflow-x-auto">
              <table className="table">
                <thead><tr><th scope="col">Method</th><th scope="col">Path</th><th scope="col">What it does</th></tr></thead>
                <tbody>{ENDPOINTS.map(([m, p, d]) => <tr key={p}><td className="whitespace-nowrap text-xs font-bold text-primary-strong">{m}</td><td><code className="text-xs">{p}</code></td><td className="text-sm text-ink-2">{d}</td></tr>)}</tbody>
              </table>
            </div>
            <p className="px-5 py-4 text-sm text-muted sm:px-6">Full description: <a href="/api/v1/openapi.json" className="font-semibold text-primary underline">openapi.json</a> (import into Postman or n8n). Errors look like <code>{"{ \"error\": { \"code\", \"message\" } }"}</code>; 402 means the trial or plan has ended.</p>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Create a token" icon={Code2} />
            {allowed ? <TokenForm /> : <p className="text-sm text-muted">Available on Growth and Pro.</p>}
          </Card>
          <Card>
            <CardHeader title="Examples" icon={Workflow} />
            <p className="text-xs font-semibold text-muted">curl — hot leads from the last 7 days</p>
            <pre className="scroll-thin mt-1.5 overflow-x-auto rounded-lg bg-subtle p-3 text-[0.72rem] leading-relaxed text-ink-2 ring-1 ring-line">{`curl "${base}/conversations?leadStatus=hot&from=2026-11-23" \\
  -H "Authorization: Bearer mv_xxxxxxxx_…"`}</pre>
            <p className="mt-4 text-xs font-semibold text-muted">n8n — HTTP Request node</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink-2">
              <li>Method GET, URL <code className="text-xs">{base}/conversations</code></li>
              <li>Authentication: Header Auth → <code className="text-xs">Authorization</code> = <code className="text-xs">Bearer &lt;token&gt;</code></li>
              <li>Or push instead of pull: add an n8n webhook in Intelligence → Integrations.</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
