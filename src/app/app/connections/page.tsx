import type { Metadata } from "next";
import Link from "next/link";
import { Bot, Brain, CreditCard, ExternalLink, Mic, PhoneCall, PlugZap, Workflow } from "lucide-react";
import {
  CONNECTIONS, CONNECTION_GROUPS, LLM_PROVIDERS, LLM_PROVIDER_IDS, SIP_CARRIERS,
  type Connection, type ConnectionGroup,
} from "@/lib/ai/providers";
import { requireUser } from "@/lib/auth/guard";
import { razorpayKeys, stripeKeys } from "@/lib/billing/provider-config";
import { connectionValues } from "@/lib/ai/connection-values";
import { decrypt, masked } from "@/lib/crypto";
import { llmKey, loadOrg, orgKeys } from "@/lib/org";
import { ADMINS } from "@/lib/roles";
import { getSettings, type AppSettings } from "@/lib/settings";
import { ActionForm } from "../_components/ActionForm";
import { Badge, Card, CardHeader, PageTitle } from "../_components/ui";
import { saveAnalysisProvider } from "./actions";
import { ConnectionForm, type FieldView } from "./ConnectionForm";

export const metadata: Metadata = { title: "Connections" };

const GROUP_ICON: Record<ConnectionGroup, typeof Bot> = { "voice-platform": PhoneCall, telephony: PhoneCall, ai: Brain, speech: Mic };

type CredState = { id?: string; error?: string; at?: string };

export default async function ConnectionsPage() {
  const user = await requireUser(ADMINS);
  const org = (await loadOrg(user.orgId))!;
  const s = await getSettings(user.orgId);
  const keys = orgKeys(org, s);
  const values = connectionValues(keys);
  const fieldValue = (name: string) => values[name] ?? null;
  const [numbers, integrations, tokens] = await Promise.all([
    user.db.phoneNumber.count(),
    user.db.integration.count(),
    user.db.apiToken.count({ where: { revokedAt: null } }).catch(() => 0),
  ]);
  const creds = (s.vapiCredentials && typeof s.vapiCredentials === "object" && !Array.isArray(s.vapiCredentials) ? s.vapiCredentials : {}) as Record<string, CredState>;
  const rz = razorpayKeys();
  const st = stripeKeys();

  /** What the workspace has for one field: its own saved key, the platform's key (platform workspace only), or nothing. */
  const view = (c: Connection): FieldView[] =>
    c.fields.map((f) => {
      const own = f.secret ? decrypt(s[f.column as keyof AppSettings] as string | null) : ((s[f.column as keyof AppSettings] as string | null) ?? null);
      const effective = fieldValue(f.name);
      const status = own
        ? f.secret ? `Saved ${masked(own)}` : "Saved"
        : effective ? "Using the platform's key (server environment)" : "Not added";
      return { name: f.name, label: f.label, secret: f.secret, placeholder: f.placeholder, value: f.secret ? undefined : own ?? "", status, saved: Boolean(own) };
    });

  const ready = (c: Connection) => c.fields.every((f) => fieldValue(f.name) || (!f.secret && f.column === "vapiPublicKey"));
  const connectedCount = CONNECTIONS.filter(ready).length;

  return (
    <>
      <PageTitle
        eyebrow="Admin"
        title="Connections"
        sub="Paste an API key, press Save, then Test — that's all. Keys are encrypted, never shown again, and belong to this workspace only. Everything works on the free tiers to start."
      >
        <Badge tone={connectedCount ? "green" : "grey"} dot>{connectedCount} of {CONNECTIONS.length} connected</Badge>
      </PageTitle>

      <Card className="mb-6">
        <CardHeader title="What you need for real calls" sub="Minimum setup — everything else is optional" icon={PlugZap} />
        <ol className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
          <Step n={1} done={Boolean(keys.vapiApiKey)} title="Vapi private + public key" body="Runs the conversation. Free credit on sign-up." />
          <Step n={2} done={Boolean((keys.twilioAccountSid && keys.twilioAuthToken) || numbers > 0)} title="A phone number" body="Twilio / Vonage / Telnyx / SIP trunk, or a free Vapi number (US, inbound only)." />
          <Step n={3} done={false} title="Connect the agent" body={<>Agents → your agent → <b>Connect / update Vapi</b>, then try <Link href="/app/test-call" className="font-semibold text-primary">Test call</Link>.</>} />
        </ol>
        <p className="mt-3 text-xs text-muted">AI model, voice and speech keys are optional: without them, calls use Vapi&apos;s own access (billed by Vapi). With your own keys, that usage is billed to your own provider accounts.</p>
      </Card>

      <div className="space-y-8">
        {CONNECTION_GROUPS.map((g) => {
          const Icon = GROUP_ICON[g.id];
          const items = CONNECTIONS.filter((c) => c.group === g.id);
          return (
            <section key={g.id} aria-labelledby={`group-${g.id}`}>
              <div className="mb-3 flex items-center gap-2">
                <Icon size={17} className="text-primary" />
                <h2 id={`group-${g.id}`} className="text-lg font-semibold text-ink">{g.title}</h2>
                <span className="text-sm text-muted">· {g.sub}</span>
              </div>

              {g.id === "ai" && (
                <Card className="mb-4">
                  <CardHeader title="Post-call analysis" sub="Which AI reads each transcript after the call (summary, answers with evidence, lead score)" icon={Bot} />
                  <ActionForm action={saveAnalysisProvider} submit="Save">
                    <select name="analysisProvider" defaultValue={s.analysisProvider ?? ""} className="input max-w-md" aria-label="Analysis provider">
                      <option value="">Automatic (rules + Vapi analysis{process.env.OPENAI_API_KEY ? " + server OpenAI key" : ""})</option>
                      {LLM_PROVIDER_IDS.map((id) => (
                        <option key={id} value={id} disabled={!llmKey(keys, id)}>
                          {LLM_PROVIDERS[id].label} · {LLM_PROVIDERS[id].analysisModel}{llmKey(keys, id) ? "" : " (add key first)"}
                        </option>
                      ))}
                    </select>
                  </ActionForm>
                </Card>
              )}

              <ul className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {items.map((c) => {
                  const fields = view(c);
                  const cred = LLM_PROVIDER_IDS.includes(c.id as never) ? creds[LLM_PROVIDERS[c.id as keyof typeof LLM_PROVIDERS].vapiCredential] : c.id === "elevenlabs" ? creds["11labs"] : creds[c.id];
                  return (
                    <li key={c.id}>
                      <Card className="h-full">
                        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-semibold text-ink">{c.label}</h3>
                            <p className="mt-0.5 text-xs leading-relaxed text-muted">{c.what}</p>
                          </div>
                          {ready(c) ? <Badge tone="green" dot>key saved</Badge> : <Badge tone="grey">not added</Badge>}
                        </div>
                        <dl className="mb-4 grid grid-cols-1 gap-2 rounded-lg bg-subtle/50 p-3 text-xs sm:grid-cols-2">
                          <div><dt className="font-bold text-ink-2">Free</dt><dd className="mt-0.5 text-muted">{c.free}</dd></div>
                          <div><dt className="font-bold text-ink-2">Paid</dt><dd className="mt-0.5 text-muted">{c.paid}</dd></div>
                        </dl>
                        <ConnectionForm id={c.id} label={c.label} fields={fields} testable={c.testable} removable={fields.some((f) => f.saved)} />
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <a href={c.signupUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary">
                            Get a key <ExternalLink size={12} />
                          </a>
                          {cred?.id && !cred.error && <span className="text-connected">Linked inside Vapi</span>}
                          {cred?.error && <span className="min-w-0 text-warning [overflow-wrap:anywhere]">Not linked in Vapi: {cred.error}</span>}
                          {!cred && fields.some((f) => f.saved) && (g.id === "ai" || c.id === "elevenlabs" || c.id === "cartesia" || c.id === "deepgram") && (
                            <span className="text-muted">Sent to Vapi on the next Connect</span>
                          )}
                        </div>
                      </Card>
                    </li>
                  );
                })}
              </ul>

              {g.id === "telephony" && (
                <Card className="mt-4">
                  <CardHeader title="Phone numbers" sub={`${numbers} number${numbers === 1 ? "" : "s"} added`} icon={PhoneCall}>
                    <Link href="/app/numbers" className="btn btn-sm">Add a number</Link>
                  </CardHeader>
                  <ul className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                    <li><b>Free Vapi number</b> <span className="text-muted">— US only, inbound only; good for testing.</span></li>
                    {SIP_CARRIERS.map((x) => <li key={x.id}><b>{x.label}</b> <span className="text-muted">— {x.note}</span></li>)}
                  </ul>
                  <p className="mt-3 text-xs text-muted">SIP carriers connect as a SIP trunk (gateway address + username/password) on the Phone numbers page — no API key needed here.</p>
                </Card>
              )}
              {g.id === "speech" && (
                <p className="mt-3 text-xs text-muted">Pick and listen to voices in <Link href="/app/voice-studio" className="font-semibold text-primary">Voice Studio</Link>. Sarvam voices are spoken through this app, so it must run on a public https address.</p>
              )}
            </section>
          );
        })}

        <section aria-labelledby="group-more" className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <h2 id="group-more" className="sr-only">Automation and payments</h2>
          <Card>
            <CardHeader title="Automation" sub="n8n, webhooks, Google Sheets, REST API" icon={Workflow}>
              <Link href="/app/automations" className="btn btn-ghost btn-sm">Open</Link>
            </CardHeader>
            <p className="text-sm text-muted">{integrations} integration{integrations === 1 ? "" : "s"} · {tokens} API token{tokens === 1 ? "" : "s"}. n8n and webhooks need no key from you: add the webhook URL from your n8n workflow. API tokens are on the <Link href="/app/developers" className="font-semibold text-primary">Developers</Link> page.</p>
          </Card>
          <Card>
            <CardHeader title="Payments" sub="Your MultiVoice subscription" icon={CreditCard}>
              <Link href="/app/billing" className="btn btn-ghost btn-sm">Billing</Link>
            </CardHeader>
            <p className="text-sm text-muted">Handled by the platform — you do not need a payment key.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge tone={rz.keyId && rz.keySecret ? "green" : "grey"} dot>Razorpay {rz.keyId && rz.keySecret ? "available" : "not set up"}</Badge>
              <Badge tone={st.secretKey ? "green" : "grey"} dot>Stripe {st.secretKey ? "available" : "not set up"}</Badge>
            </div>
          </Card>
        </section>
      </div>
    </>
  );
}

function Step({ n, done, title, body }: { n: number; done: boolean; title: string; body: React.ReactNode }) {
  return (
    <li className="flex gap-3 rounded-lg border border-line p-3">
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${done ? "bg-primary text-on-primary" : "bg-subtle text-muted ring-1 ring-line"}`}>{done ? "✓" : n}</span>
      <span className="min-w-0">
        <span className="block font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-xs text-muted">{body}</span>
      </span>
    </li>
  );
}
